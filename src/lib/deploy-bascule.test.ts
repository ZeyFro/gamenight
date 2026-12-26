// @vitest-environment node
// Bascule vers le secours (H03) : le Worker Cloudflare essayé en vrai HTTP, entre un faux serveur maison qu'on coupe et
// qu'on rallume, et un faux Vercel.
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Recu = { methode: string; chemin: string; corps: string; entetes: IncomingHttpHeaders };
type Faux = { serveur: Server; port: number; recus: Recu[]; statut: number; lenteur: number; redirection?: string };

async function faux(nom: string, port = 0): Promise<Faux> {
  const f = { recus: [], statut: 200, lenteur: 0 } as unknown as Faux;
  f.serveur = createServer((req, res) => {
    let corps = "";
    req.on("data", (d) => (corps += d));
    req.on("end", () => {
      f.recus.push({ methode: req.method!, chemin: req.url!, corps, entetes: req.headers });
      setTimeout(() => {
        if (f.redirection) return void res.writeHead(303, { location: `http://127.0.0.1:${f.port}${f.redirection}` }).end();
        res.writeHead(f.statut, { "content-type": "text/plain", "set-cookie": ["a=1", "b=2"] }).end(nom);
      }, f.lenteur);
    });
  });
  await new Promise<void>((ok) => f.serveur.listen(port, "127.0.0.1", ok));
  f.port = (f.serveur.address() as { port: number }).port;
  return f;
}
const couper = (s: Server) => new Promise<void>((ok) => (s.closeAllConnections(), s.close(() => ok())));

let maison: Faux;
let vercel: Faux;
let relais: Server;
let env: Record<string, string>;

beforeEach(async () => {
  vi.resetModules(); // le Worker garde en mémoire les pannes récentes : neuve à chaque essai
  vi.spyOn(console, "warn").mockImplementation(() => {});
  maison = await faux("maison");
  vercel = await faux("vercel");
  env = {
    BASCULE_ENABLED: "true",
    PRINCIPAL_URL: `http://127.0.0.1:${maison.port}`,
    SECOURS_URL: `http://127.0.0.1:${vercel.port}`,
    DELAI_PAGE_MS: "300",
    DELAI_DISCORD_MS: "300",
    PAUSE_SECONDES: "0.001",
  };
  const { demarrer } = await import("../../deploy/cloudflare/essai-local.mjs");
  relais = await demarrer(env);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all([relais, maison.serveur, vercel.serveur].filter((s) => s.listening).map(couper));
});

async function appeler(chemin: string, init: RequestInit = {}) {
  const r = await fetch(`http://127.0.0.1:${(relais.address() as { port: number }).port}${chemin}`, { redirect: "manual", ...init });
  return { statut: r.status, texte: await r.text(), secours: r.headers.get("x-gn-secours"), entetes: r.headers };
}
const post = (corps = "x", entetes: Record<string, string> = {}): RequestInit => ({ method: "POST", body: corps, headers: entetes });

describe("bascule éteinte (défaut)", () => {
  it.each([undefined, "", "TRUE", "1"])("BASCULE_ENABLED=%s : tout va au serveur maison, même en panne", async (valeur) => {
    if (valeur === undefined) delete env.BASCULE_ENABLED;
    else env.BASCULE_ENABLED = valeur;
    maison.statut = 530;
    expect((await appeler("/sessions")).statut).toBe(530);
    expect((await appeler("/sessions", post())).statut).toBe(530);
    expect(vercel.recus).toHaveLength(0);
  });
});

describe("panne puis retour", () => {
  it("serveur coupé : les pages viennent de Vercel ; rallumé : elles reviennent toutes seules", async () => {
    expect(await appeler("/sessions?tab=a")).toMatchObject({ texte: "maison", secours: null });
    const port = maison.port;
    await couper(maison.serveur);
    expect(await appeler("/sessions?tab=a")).toMatchObject({ statut: 200, texte: "vercel", secours: "vercel" });
    expect(vercel.recus.at(-1)!.chemin).toBe("/sessions?tab=a");
    maison = await faux("maison", port);
    await new Promise((ok) => setTimeout(ok, 20));
    expect(await appeler("/sessions?tab=a")).toMatchObject({ texte: "maison", secours: null });
  });

  it.each([502, 504, 521, 530])("la passerelle répond %s : secours", async (statut) => {
    maison.statut = statut;
    expect((await appeler("/")).texte).toBe("vercel");
  });

  it.each([404, 500, 503])("l'application répond %s : sa réponse est gardée", async (statut) => {
    maison.statut = statut;
    expect(await appeler("/")).toMatchObject({ statut, texte: "maison" });
    expect(vercel.recus).toHaveLength(0);
  });

  it("serveur figé : la page part au secours après le délai", async () => {
    maison.lenteur = 2000;
    expect((await appeler("/")).texte).toBe("vercel");
  });

  it("les deux cookies et les cookies du visiteur passent", async () => {
    maison.statut = 530;
    const r = await appeler("/", { headers: { cookie: "session=abc" } });
    expect(r.entetes.getSetCookie()).toEqual(["a=1", "b=2"]);
    expect(vercel.recus[0].entetes.cookie).toBe("session=abc");
  });

  it("une redirection de Vercel reste sur l'adresse publique", async () => {
    maison.statut = 530;
    vercel.redirection = "/?pause=1";
    const r = await appeler("/api/auth/signin");
    expect(r.entetes.get("location")).toBe(`http://127.0.0.1:${(relais.address() as { port: number }).port}/?pause=1`);
  });

  it("après deux échecs, le serveur maison n'est plus attendu pendant la pause", async () => {
    env.PAUSE_SECONDES = "60";
    maison.statut = 530;
    await appeler("/");
    await appeler("/");
    await appeler("/");
    expect(maison.recus).toHaveLength(2);
    // Une écriture essaie quand même le serveur : il est peut-être revenu.
    maison.statut = 200;
    expect((await appeler("/sessions", post())).texte).toBe("maison");
    expect((await appeler("/")).texte).toBe("maison");
  });

  it("fichier inconnu du serveur maison (page venue du secours) : cherché sur Vercel", async () => {
    maison.statut = 404;
    expect((await appeler("/_next/static/chunks/x.js")).texte).toBe("vercel");
  });

  it("Vercel injoignable aussi : page de pause, jamais une erreur brute", async () => {
    await couper(maison.serveur);
    await couper(vercel.serveur);
    const r = await appeler("/", { headers: { accept: "text/html" } });
    expect(r).toMatchObject({ statut: 503, secours: "pause" });
    expect(r.texte).toContain("GameNight est en pause");
    expect(r.texte).not.toContain("enregistrée");
  });
});

describe("jamais deux bases qui écrivent", () => {
  it.each(["/sessions", "/api/discord/webhook-events", "/api/auth/signout", "/api/push/subscription"])("écriture sur %s en panne : refusée, rien n'atteint Vercel", async (chemin) => {
    maison.statut = 530;
    expect(await appeler(chemin, post())).toMatchObject({ statut: 503, secours: "pause" });
    expect(vercel.recus).toHaveLength(0);
  });

  it("une écriture lente n'est ni coupée ni renvoyée ailleurs", async () => {
    maison.lenteur = 600;
    expect((await appeler("/sessions", post("long"))).texte).toBe("maison");
    expect(vercel.recus).toHaveLength(0);
  });

  it("commande Discord : le corps et la signature arrivent intacts au secours", async () => {
    maison.statut = 530;
    const r = await appeler("/api/discord/interactions", post('{"type":2,"é":"ü"}', { "x-signature-ed25519": "sig", "x-signature-timestamp": "123" }));
    expect(r.texte).toBe("vercel");
    expect(vercel.recus[0]).toMatchObject({ methode: "POST", corps: '{"type":2,"é":"ü"}' });
    expect(vercel.recus[0].entetes).toMatchObject({ "x-signature-ed25519": "sig", "x-signature-timestamp": "123" });
  });

  it.each(["/api/health", "/api/cron/reminders", "/api/backfill/igdb-coop"])("%s ne bascule jamais : la panne reste visible", async (chemin) => {
    maison.statut = 530;
    expect((await appeler(chemin)).statut).toBe(530);
    expect(vercel.recus).toHaveLength(0);
  });
});
