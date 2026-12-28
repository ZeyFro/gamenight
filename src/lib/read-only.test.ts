import { generateKeyPairSync, sign } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ GET: vi.fn(async () => new Response("ok")), POST: vi.fn(async () => new Response("ok")) }));
vi.mock("@/auth", () => ({ handlers: auth }));
const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => request.headers }));

import { checkCronAuth } from "./cron-auth";
import { handleDiscordInteraction } from "./discord-interactions";
import { isVercelPreview } from "./preview-safety";
import { assertWritable, isReadOnlyMode, pausePath, pauseRedirect, pauseResponse } from "./read-only";
import { refuseActionWhilePaused } from "./read-only-action";
import { isReadOnlySql } from "./read-only-prisma";
import { GET, POST } from "@/app/api/auth/[...nextauth]/route";
import { voiceWorkerExpected } from "../../scripts/gamenight-server.mjs";

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("interrupteur READ_ONLY_MODE", () => {
  it.each([[undefined, false], ["", false], ["1", false], ["TRUE", false], ["true", true]])("« %s » : %s", (value, on) => {
    expect(isReadOnlyMode({ READ_ONLY_MODE: value })).toBe(on);
  });

  it("éteint : rien ne change", async () => {
    vi.stubEnv("READ_ONLY_MODE", undefined);
    expect(pauseResponse()).toBeNull();
    expect(pauseRedirect()).toBeNull();
    expect(() => assertWritable("fichier")).not.toThrow();
    request.headers = new Headers({ "next-action": "x" });
    await expect(refuseActionWhilePaused()).resolves.toBeUndefined();
    await GET(new NextRequest("https://g.test/api/auth/callback/discord?code=x"));
    await POST(new NextRequest("https://g.test/api/auth/signin/discord", { method: "POST" }));
    expect(auth.GET).toHaveBeenCalledOnce();
    expect(auth.POST).toHaveBeenCalledOnce();
  });

  it("allumé : instance isolée, même en Production, crons à 503 et worker vocal arrêté", () => {
    expect(isVercelPreview({ READ_ONLY_MODE: "true", VERCEL_ENV: "production" })).toBe(true);
    expect(isVercelPreview({ READ_ONLY_MODE: "true", GAMENIGHT_RUNTIME_MODE: "primary" })).toBe(true);
    const voice = { VOICE_PRESENCE_WORKER_MODE: "standalone", VOICE_PRESENCE_ENABLED: "true" };
    expect(voiceWorkerExpected(voice)).toBe(true);
    expect(voiceWorkerExpected({ ...voice, READ_ONLY_MODE: "true" })).toBe(false);
    vi.stubEnv("READ_ONLY_MODE", "true");
    expect(checkCronAuth("s", "Bearer s")).toEqual({ ok: false, status: 503 });
  });
});

describe("retour à la page après un refus", () => {
  it.each([
    [null, "/?pause=1"],
    ["https://g.test/sessions/abc?tab=history&pause=99", "/sessions/abc?tab=history&pause=1"],
    ["https://g.test//pirate.test/x", "/pirate.test/x?pause=1"],
    ["pas une adresse", "/?pause=1"],
  ])("%s", (referer, expected) => { expect(pausePath(referer, 1)).toBe(expected); });

  it("affichage d'une page : jamais détourné ; action avec ou sans JavaScript : arrêtée", async () => {
    vi.stubEnv("READ_ONLY_MODE", "true");
    request.headers = new Headers({ referer: "https://g.test/chat" });
    await expect(refuseActionWhilePaused()).resolves.toBeUndefined();
    const actions: Record<string, string>[] = [{ "next-action": "x" }, { "content-type": "multipart/form-data; boundary=x" }];
    for (const action of actions) {
      request.headers = new Headers({ referer: "https://g.test/chat", ...action });
      await expect(refuseActionWhilePaused()).rejects.toMatchObject({ digest: expect.stringMatching(/^NEXT_REDIRECT;replace;\/chat\?pause=\d+/) });
    }
  });
});

describe("connexion Discord", () => {
  beforeEach(() => { vi.stubEnv("READ_ONLY_MODE", "true"); });

  it("départ, retour de Discord et autres envois : écran de pause", async () => {
    for (const response of [
      await GET(new NextRequest("https://g.test/api/auth/callback/discord?code=x&state=y")),
      await GET(new NextRequest("https://g.test/api/auth/signin")),
      await POST(new NextRequest("https://g.test/api/auth/signin/discord", { method: "POST" })),
      await POST(new NextRequest("https://g.test/api/auth/session", { method: "POST" })),
    ]) {
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toMatch(/^\/\?pause=\d+$/);
    }
    expect(auth.GET).not.toHaveBeenCalled();
    expect(auth.POST).not.toHaveBeenCalled();
  });

  it("lecture de la session et déconnexion restent possibles", async () => {
    expect((await GET(new NextRequest("https://g.test/api/auth/session"))).status).toBe(200);
    expect((await POST(new NextRequest("https://g.test/api/auth/signout", { method: "POST" }))).status).toBe(200);
  });
});

describe("interactions Discord", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const send = (body: object) => {
    const rawBody = JSON.stringify(body);
    const timestamp = String(Math.floor(Date.now() / 1000));
    return handleDiscordInteraction({ rawBody, timestamp, signature: sign(null, Buffer.from(timestamp + rawBody), privateKey).toString("hex") });
  };
  beforeEach(() => {
    vi.stubEnv("READ_ONLY_MODE", "true");
    vi.stubEnv("DISCORD_APP_PUBLIC_KEY", publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("hex"));
  });

  it("commande, bouton : réponse privée, aucune tâche de fond", async () => {
    for (const body of [
      { type: 2, data: { name: "soiree" } }, { type: 2, data: { name: "famille" } }, { type: 2, data: { name: "inconnue" } },
      { type: 3, data: { custom_id: "gn:tower:x" } }, { type: 3, data: { custom_id: "gn:rsvp:x" } },
    ]) {
      expect(await send(body)).toEqual({
        status: 200, body: { type: 4, data: { content: "GameNight est en pause, retour bientôt.", flags: 64, allowed_mentions: { parse: [] } } },
      });
    }
  });

  it("ping de Discord et saisie assistée : réponses valides", async () => {
    expect(await send({ type: 1 })).toEqual({ status: 200, body: { type: 1 } });
    expect(await send({ type: 4, data: { name: "soiree" } })).toEqual({ status: 200, body: { type: 8, data: { choices: [] } } });
  });

  it("signature invalide : toujours refusée", async () => {
    expect((await handleDiscordInteraction({ rawBody: "{}", timestamp: "1", signature: "00".repeat(64) })).status).toBe(401);
  });
});

describe("SQL brut", () => {
  it.each([
    "SELECT 1", ' select "update", "delete" from "User";', "WITH a AS (SELECT 1) SELECT * FROM a", "SELECT 'insert; drop' AS x -- update",
  ])("lecture : %s", (sql) => { expect(isReadOnlySql(sql)).toBe(true); });
  it.each([
    "", "INSERT INTO t VALUES (1)", "WITH a AS (DELETE FROM t RETURNING *) SELECT * FROM a", "SELECT * FROM t FOR UPDATE",
    "SELECT * FROM t FOR NO KEY UPDATE", "SELECT * FROM t FOR KEY SHARE", "SELECT * FROM t FOR SHARE SKIP LOCKED", "SELECT nextval('s')",
    "SELECT pg_try_advisory_lock(1)", "SELECT * INTO b FROM a", "SELECT 1; DELETE FROM t", "TRUNCATE t", "SET ROLE x", "BEGIN",
  ])("refus : %s", (sql) => { expect(isReadOnlySql(sql)).toBe(false); });
});

it("tout envoi ou effacement de fichier Blob vérifie la pause juste avant", () => {
  const src = join(__dirname, "..");
  const files = readdirSync(src, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name) && !entry.name.includes(".test."))
    .map((entry) => join(entry.parentPath, entry.name));
  // Un seul fichier parle au stockage : ailleurs, un envoi direct chez Vercel échapperait au serveur maison (MEDIA_DIR).
  expect(files.filter((file) => readFileSync(file, "utf8").includes('from "@vercel/blob"'))).toEqual([join(src, "lib", "media-store.ts")]);
  const users = files.filter((file) => /import \{[^}]*\b(put|del)\b[^}]*\} from "@\/lib\/media-store"/.test(readFileSync(file, "utf8")));
  expect(users.length).toBeGreaterThan(4);
  for (const file of users) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, index) => {
      if (/^\s*\*/.test(line) || !/(await |=> |\.)(put|del)\(/.test(line)) return;
      expect(lines[index - 1], `${file}:${index + 1}`).toContain("assertWritable(");
    });
  }
});
