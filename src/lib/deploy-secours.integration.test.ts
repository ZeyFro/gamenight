// @vitest-environment node
// #1151 : un compte supprimé ou exclu sur le serveur maison doit disparaître aussi du site de secours. Deux bases LOCALES
// jetables : le « serveur » et la « copie de secours ». Il faut psql, pg_dump, pg_restore et curl.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const BASE = process.env.TEST_DATABASE_URL;
const SERVEUR = `gn_secours_serveur_${process.pid}`;
const SECOURS = `gn_secours_copie_${process.pid}`;
const DEPLOY = path.resolve(__dirname, "../../deploy");
const adresse = (base: string) => Object.assign(new URL(BASE!), { pathname: `/${base}`, search: "" }).href;

// Le code de l'application travaille sur la base choisie par l'essai : le serveur, ou la copie de secours.
const branche = vi.hoisted(() => ({ db: {} as object }));
vi.mock("@/lib/prisma", () => ({ prisma: new Proxy({}, { get: (_cible, nom) => Reflect.get(branche.db, nom) }) }));
vi.mock("@vercel/blob", () => ({ del: vi.fn(), list: vi.fn(async () => ({ blobs: [], hasMore: false })), head: vi.fn(), put: vi.fn() }));

describe.skipIf(!BASE)("copie vers le secours (deux bases locales)", () => {
  let serveur: PrismaClient;
  let secours: PrismaClient;
  let dossier: string;
  let vercel: Server;
  let enPause = true;
  let recu = "";
  const ids = {} as Record<"alice" | "bob" | "carol", string>;

  const psql = (sql: string, base = "postgres") => execFileSync("psql", ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-d", adresse(base), "-c", sql], { stdio: "pipe" });

  // Asynchrone : le faux Vercel répond depuis ce même processus.
  const lancer = (script: string, args: string[] = [], env: Record<string, string> = {}) =>
    new Promise<{ code: number | null; sortie: string }>((fini) => {
      const p = spawn("bash", [path.join(DEPLOY, script), ...args], {
        env: { ...process.env, SECOURS_EN_PAUSE: "oui", SECOURS_DATABASE_URL: adresse(SECOURS), CIBLE_DATABASE_URL: adresse(SERVEUR), GN_SAUVEGARDES: dossier, GN_DIR: dossier, ...env },
      });
      let sortie = "";
      p.stdout.on("data", (d) => (sortie += d));
      p.stderr.on("data", (d) => (sortie += d));
      p.on("close", (code) => fini({ code, sortie }));
    });
  const miroir = (args: string[] = [], env: Record<string, string> = {}) => lancer("secours-miroir.sh", args, env);
  const phrase = () => `--confirmation=ECRASER ${new URL(BASE!).hostname}/${SECOURS}`;

  /** Ce que le site de secours annonce à la bascule : la date de sa copie, ou rien. */
  async function copieAnnoncee() {
    vi.stubEnv("READ_ONLY_MODE", "true");
    branche.db = secours;
    const { GET } = await import("@/app/api/secours/copie/route");
    vi.stubEnv("HEALTH_CHECK_SECRET", "jeton-de-sonde");
    const reponse = await GET(new Request("http://secours.test/api/secours/copie", { headers: { authorization: "Bearer jeton-de-sonde" } }));
    branche.db = serveur;
    vi.unstubAllEnvs();
    return ((await reponse.json()) as { copie: string | null }).copie;
  }

  beforeAll(async () => {
    dossier = mkdtempSync(path.join(tmpdir(), "gn-secours-"));
    for (const base of [SERVEUR, SECOURS]) psql(`create database ${base}`);
    execFileSync("npx", ["prisma", "migrate", "deploy"], { env: { ...process.env, DATABASE_URL: adresse(SERVEUR) }, stdio: "pipe" });
    serveur = new PrismaClient({ datasourceUrl: adresse(SERVEUR) });
    secours = new PrismaClient({ datasourceUrl: adresse(SECOURS) });
    branche.db = serveur;

    // La communauté par défaut vient des migrations.
    const communaute = await serveur.community.update({ where: { slug: "default" }, data: { status: "ACTIVE", discordGuildId: "111111111111111111" } });
    for (const [cle, discordId, discordName] of [["alice", "812345678901234567", "AliceUnique"], ["bob", "912345678901234567", "BobUnique"], ["carol", "712345678901234567", "CarolUnique"]] as const) {
      ids[cle] = (await serveur.user.create({ data: { discordId, discordName } })).id;
      await serveur.membership.create({ data: { communityId: communaute.id, userId: ids[cle], role: cle === "carol" ? "OWNER" : "MEMBER" } });
    }

    vercel = createServer((req, res) => {
      if (req.method === "GET") recu = `${req.method} ${req.url} ${req.headers.authorization}`;
      res.writeHead(200, enPause ? { "x-gn-lecture-seule": "1" } : {}).end();
    });
    await new Promise<void>((ok) => vercel.listen(0, "127.0.0.1", ok));
    writeFileSync(path.join(dossier, "secours.env"), `SECOURS_URL='http://127.0.0.1:${(vercel.address() as { port: number }).port}/'\n`);
  }, 180_000);

  afterAll(async () => {
    await serveur?.$disconnect();
    await secours?.$disconnect();
    vercel?.close();
    for (const base of [SERVEUR, SECOURS]) psql(`drop database if exists ${base} with (force)`);
    rmSync(dossier, { recursive: true, force: true });
  });

  it("rien ne s'écrit sans la pause de Vercel, ni automatiquement avant une première copie faite à la main", async () => {
    expect(await miroir([], { SECOURS_EN_PAUSE: "" })).toMatchObject({ code: 2, sortie: expect.stringContaining("en pause") });
    expect(await miroir()).toMatchObject({ code: 2, sortie: expect.stringContaining("--premiere") });
    expect(await miroir(["--premiere", "--confirmation=oui"])).toMatchObject({ code: 2, sortie: expect.stringContaining("confirmation attendue") });
    expect(await miroir(["--premiere", phrase()], { SECOURS_DATABASE_URL: adresse(SERVEUR) })).toMatchObject({ code: 2, sortie: expect.stringContaining("la même base") });
    await expect(secours.user.count()).rejects.toThrow();
    expect(await copieAnnoncee()).toBeNull();
  }, 60_000);

  it("le script lancé sur le serveur refuse tant que Vercel n'annonce pas la lecture seule", async () => {
    enPause = false;
    expect(await lancer("copie-secours.sh", [], { GN_DOCKER: "echo" })).toMatchObject({ code: 2, sortie: expect.stringContaining("n'annonce pas la lecture seule") });
    enPause = true;
    const r = await lancer("copie-secours.sh", ["--premiere"], { GN_DOCKER: "echo" });
    expect(r).toMatchObject({ code: 0, sortie: expect.stringMatching(/SECOURS_EN_PAUSE=oui outils \/outils\/secours-miroir\.sh --premiere/) });
  }, 60_000);

  it("« --verifier » demande la date au secours avec le secret du serveur, sans rien copier", async () => {
    writeFileSync(path.join(dossier, "app.env"), "HEALTH_CHECK_SECRET=jeton-de-sonde\n");
    const r = await lancer("copie-secours.sh", ["--verifier"], { GN_DOCKER: "false" });
    expect(r.code).toBe(0);
    expect(recu).toBe("GET /api/secours/copie Bearer jeton-de-sonde");
  }, 60_000);

  it("compte supprimé et membre exclu après la copie : ils disparaissent du secours à la copie suivante", async () => {
    expect(await miroir(["--premiere", phrase()])).toMatchObject({ code: 0, sortie: expect.stringContaining("SECOURS À JOUR : 3 compte(s)") });
    const premiere = await copieAnnoncee();
    expect(Date.now() - Date.parse(premiere!)).toBeLessThan(60_000);

    const { deleteAccount } = await import("@/lib/account-deletion");
    const { syncOAuthMemberships } = await import("@/lib/community-oauth");
    expect((await deleteAccount(ids.alice)).status).toBe("deleted");
    await serveur.$transaction((tx) => syncOAuthMemberships(tx, ids.bob, [], new Date())); // Bob n'est plus sur le serveur Discord

    // Le défaut (#1151) : sans nouvelle copie, le secours les montre encore.
    expect((await secours.user.findUniqueOrThrow({ where: { id: ids.alice } })).discordName).toBe("AliceUnique");
    expect(await secours.membership.count({ where: { userId: ids.bob, status: "ACTIVE" } })).toBe(1);

    expect(await miroir()).toMatchObject({ code: 0, sortie: expect.stringContaining("SECOURS À JOUR") });
    expect((await secours.user.findUniqueOrThrow({ where: { id: ids.alice } })).discordName).toBe("Ancien membre");
    expect(await secours.user.count({ where: { discordName: "AliceUnique" } })).toBe(0);
    expect(await secours.membership.count({ where: { userId: ids.alice } })).toBe(0);
    expect(await secours.membership.count({ where: { userId: ids.bob, status: "ACTIVE" } })).toBe(0);
    expect(await secours.membership.count({ where: { userId: ids.carol, status: "ACTIVE" } })).toBe(1);
    expect(Date.parse((await copieAnnoncee())!)).toBeGreaterThanOrEqual(Date.parse(premiere!));

    // Plus rien de nouveau : la base du secours n'est pas réveillée.
    expect(await miroir()).toEqual({ code: 0, sortie: "" });
  }, 90_000);

  it("copie qui échoue après une suppression : le secours reste en pause, sa base intacte", async () => {
    psql("alter table gn_secours.copie add constraint panne check (faite_le < '2000-01-01') not valid", SECOURS);
    await serveur.membership.updateMany({ where: { userId: ids.carol }, data: { status: "REMOVED" } });
    const r = await miroir();
    expect(r.code).not.toBe(0);
    expect(await copieAnnoncee()).toBeNull();
    expect(await secours.membership.count({ where: { userId: ids.carol, status: "ACTIVE" } })).toBe(1);
    // La fois suivante, elle reprend d'elle-même.
    psql("alter table gn_secours.copie drop constraint panne", SECOURS);
    expect((await miroir()).code).toBe(0);
    expect(await secours.membership.count({ where: { userId: ids.carol, status: "ACTIVE" } })).toBe(0);
    expect(await copieAnnoncee()).not.toBeNull();
  }, 90_000);

  it("base du serveur vidée : le secours n'est pas écrasé", async () => {
    psql('truncate "User" cascade', SERVEUR);
    expect(await miroir()).toMatchObject({ code: 2, sortie: expect.stringContaining("rien n'a été écrit") });
    expect(await secours.user.count()).toBe(3);
  }, 60_000);

  it("la route n'existe pas sur le site normal, et ne répond pas sans le secret", async () => {
    const { GET } = await import("@/app/api/secours/copie/route");
    const demande = new Request("http://secours.test/api/secours/copie", { headers: { authorization: "Bearer faux" } });
    expect((await GET(demande)).status).toBe(404);
    vi.stubEnv("READ_ONLY_MODE", "true");
    vi.stubEnv("HEALTH_CHECK_SECRET", "jeton-de-sonde");
    expect((await GET(demande)).status).toBe(401);
    vi.stubEnv("HEALTH_CHECK_SECRET", "");
    expect((await GET(demande)).status).toBe(503);
    vi.unstubAllEnvs();
  });
});
