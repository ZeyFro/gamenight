// @vitest-environment node
// Tâches planifiées du serveur maison (H02) : les minuteurs couvrent les routes du code, et le lanceur
// ne laisse jamais sortir CRON_SECRET. Essais réels contre un faux serveur local.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const RACINE = path.resolve(__dirname, "../..");
const LANCEUR = path.join(RACINE, "deploy/taches/appeler.sh");
const MINUTEURS = path.join(RACINE, "deploy/taches/minuteurs");
const SECRET = "secret-d-essai-9f2c";
const MANUELS = ["igdb-coop", "seed-reconcile"];

const planifiees = readdirSync(MINUTEURS).map((f) => f.replace(/^gamenight-tache@(.+)\.timer$/, "$1"));
const routes = (dossier: string) =>
  readdirSync(path.join(RACINE, "src/app/api", dossier)).filter((n) => existsSync(path.join(RACINE, "src/app/api", dossier, n, "route.ts")));

let serveur: Server;
let base: string;
let dossier: string;
let recues: { methode: string; chemin: string; autorisation: string | undefined }[] = [];
let reponse = 200;

beforeAll(async () => {
  dossier = mkdtempSync(path.join(tmpdir(), "gn-taches-"));
  serveur = createServer((req, res) => {
    recues.push({ methode: req.method!, chemin: req.url!, autorisation: req.headers.authorization });
    // La route renvoie ici le secret reçu : le lanceur ne doit pas le recopier dans le journal.
    res.writeHead(reponse).end(`{"recu":"${req.headers.authorization}"}`);
  });
  await new Promise<void>((ok) => serveur.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(serveur.address() as { port: number }).port}`;
});
afterAll(() => {
  serveur.close();
  rmSync(dossier, { recursive: true, force: true });
});
beforeEach(() => {
  recues = [];
  reponse = 200;
});

const REGLAGES = `TACHES_SERVEUR_ENABLED=true\nGAMENIGHT_RUNTIME_MODE="primary"\nCRON_SECRET='${SECRET}'\n`;

function lancer(tache: string, reglages = REGLAGES, env: Record<string, string> = {}) {
  const fichier = path.join(dossier, "app.env-essai");
  writeFileSync(fichier, reglages);
  return new Promise<{ code: number | null; sortie: string }>((ok) => {
    const p = spawn("bash", [LANCEUR, tache], {
      env: { PATH: process.env.PATH, GN_ENV: fichier, GN_BASE_URL: base, GN_PAUSE: "0", GN_TENTATIVES: "2", ...env } as unknown as NodeJS.ProcessEnv,
    });
    let sortie = "";
    p.stdout.on("data", (d) => (sortie += d));
    p.stderr.on("data", (d) => (sortie += d));
    p.on("close", (code) => ok({ code, sortie }));
  });
}

describe("minuteurs", () => {
  it("chaque route planifiable a son minuteur, et aucun minuteur sans route", () => {
    const attendues = [...routes("cron"), ...routes("backfill")].filter((n) => !MANUELS.includes(n));
    expect([...planifiees].sort()).toEqual(attendues.sort());
  });

  it("la méthode appelée existe dans la route, secret transmis en en-tête", async () => {
    for (const tache of planifiees) {
      recues = [];
      const { code, sortie } = await lancer(tache);
      expect(code, sortie).toBe(0);
      const [{ methode, chemin, autorisation }] = recues;
      expect(autorisation).toBe(`Bearer ${SECRET}`);
      const source = readFileSync(path.join(RACINE, "src/app", chemin, "route.ts"), "utf8");
      expect(source, `${methode} ${chemin}`).toMatch(new RegExp(`export (async function|const) ${methode}\\b`));
    }
  }, 30_000);

  it("chaque horaire est en heure de Paris, et aucun fichier ne porte de secret", () => {
    for (const nom of planifiees) {
      const unite = readFileSync(path.join(MINUTEURS, `gamenight-tache@${nom}.timer`), "utf8");
      expect(unite).toMatch(/^OnCalendar=.+ Europe\/Paris$/m);
      expect(unite).not.toMatch(/SECRET|Bearer/);
    }
  });

  it("le secret n'est jamais un argument de curl", () => {
    const source = readFileSync(LANCEUR, "utf8");
    expect(source).toMatch(/curl -q -K -/);
    expect(source).not.toMatch(/(-H|--header)\b/);
  });
});

describe("lanceur", () => {
  it("n'écrit jamais le secret, même si la réponse le contient", async () => {
    for (const statut of [200, 500]) {
      reponse = statut;
      const { code, sortie } = await lancer("reminders");
      expect(code).toBe(statut === 200 ? 0 : 1);
      expect(sortie).toContain("***");
      expect(sortie).not.toContain(SECRET);
    }
  });

  it("202 = accepté ; 401 et 503 = échec, sans nouvel essai", async () => {
    reponse = 202;
    expect((await lancer("booster-sync")).sortie).toContain("202");
    for (const statut of [401, 503]) {
      recues = [];
      reponse = statut;
      expect((await lancer("reminders")).code).toBe(1);
      expect(recues).toHaveLength(1);
    }
  });

  it.each([
    ["interrupteur absent", `GAMENIGHT_RUNTIME_MODE=primary\nCRON_SECRET=x\n`],
    ["lecture seule", `${REGLAGES}READ_ONLY_MODE=true\n`],
    ["essai isolé", `${REGLAGES}GAMENIGHT_RUNTIME_MODE=isolated\n`],
  ])("n'appelle rien : %s", async (_cas, reglages) => {
    expect((await lancer("reminders", reglages)).code).toBe(0);
    expect(recues).toHaveLength(0);
  });

  it("refuse une tâche inconnue, une adresse distante et un secret vide", async () => {
    expect((await lancer("seed-reconcile")).code).toBe(2);
    expect((await lancer("reminders", REGLAGES, { GN_BASE_URL: "https://example.com" })).code).toBe(1);
    expect((await lancer("reminders", `TACHES_SERVEUR_ENABLED=true\nGAMENIGHT_RUNTIME_MODE=primary\n`)).code).toBe(1);
    expect(recues).toHaveLength(0);
  });

  it("application arrêtée : réessaie puis échoue", async () => {
    const { code, sortie } = await lancer("reminders", REGLAGES, { GN_BASE_URL: "http://127.0.0.1:1" });
    expect(code).toBe(1);
    expect(sortie).toContain("curl 7");
  });
});
