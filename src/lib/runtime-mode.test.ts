import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => ({ sendNotification: vi.fn(), findMany: vi.fn(), claim: vi.fn() }));
vi.mock("web-push", () => ({ sendNotification: push.sendNotification }));
vi.mock("@/lib/prisma", () => ({ prisma: { webPushSubscription: { findMany: push.findMany } } }));
vi.mock("@/lib/notification-delivery", async (original) => ({ ...(await original<object>()), claimNextDelivery: push.claim }));

import { checkCronAuth } from "./cron-auth";
import { postToDiscord } from "./discord";
import * as rest from "./discord-rest";
import { processNextDelivery } from "./notification-executor";
import { isVercelPreview } from "./preview-safety";
import { publishTowerWelcomePanel } from "./tower-onboarding-panel";
import { voicePresenceWorkerConfig } from "./voice-presence-worker";
import { sendUserWebPush } from "./web-push-delivery";
import { voiceWorkerExpected } from "../../scripts/gamenight-server.mjs";

const ID = "123456789012345678";
const deadline = () => new Date(Date.now() + 30_000);
const voiceEnv = {
  VOICE_PRESENCE_WORKER_MODE: "standalone", VOICE_PRESENCE_ENABLED: "true", DISCORD_BOT_TOKEN: "faux",
  VOICE_PRESENCE_CONSENT_DECISION: "20261023-consentement-v1", VOICE_PRESENCE_RETENTION_DECISION: "20261023-retention-v1",
};

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("GAMENIGHT_RUNTIME_MODE", () => {
  it.each([
    [undefined, false], ["primary", false], ["isolated", true], ["typo", true], ["", true],
  ])("hors Vercel, « %s » : isolée = %s", (mode, isolated) => {
    expect(isVercelPreview({ GAMENIGHT_RUNTIME_MODE: mode })).toBe(isolated);
  });

  it("Vercel garde son comportement, quel que soit le mode", () => {
    for (const mode of [undefined, "primary", "isolated", "typo"]) {
      expect(isVercelPreview({ VERCEL_ENV: "preview", GAMENIGHT_RUNTIME_MODE: mode })).toBe(true);
      expect(isVercelPreview({ VERCEL_ENV: "production", GAMENIGHT_RUNTIME_MODE: mode })).toBe(false);
    }
  });
});

describe("mode isolated : rien ne part, même avec tous les jetons", () => {
  let fetchMock: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.stubEnv("VERCEL_ENV", undefined);
    vi.stubEnv("GAMENIGHT_RUNTIME_MODE", "isolated");
    vi.stubEnv("DISCORD_BOT_TOKEN", "faux");
    vi.stubEnv("DISCORD_WEBHOOK_URL", "https://discord.com/api/webhooks/1/faux");
    fetchMock = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("aucun appel attendu"));
  });
  afterEach(() => { expect(fetchMock).not.toHaveBeenCalled(); });

  it("webhook, message de salon, ouverture de MP et modification de message", async () => {
    expect(await postToDiscord({ title: "non", color: 0 })).toEqual({ ok: false, error: "preview_blocked" });
    const message = { content: "non", allowedMentions: { parse: [] as [] }, deadline: deadline() };
    for (const result of [
      await rest.sendChannelMessage({ channelId: ID, ...message }),
      await rest.editChannelMessage({ channelId: ID, messageId: ID, ...message }),
      await rest.openDmChannel({ userId: ID, deadline: deadline() }),
    ]) expect(result).toMatchObject({ ok: false, kind: "not_configured" });
  });

  it("panneau d'accueil", async () => {
    vi.stubEnv("TOWER_ONBOARDING_PANEL_ENABLED", "true");
    vi.stubEnv("TOWER_DISCORD_GUILD_ID", ID);
    vi.stubEnv("TOWER_DISCORD_WELCOME_CHANNEL_ID", ID);
    expect(await publishTowerWelcomePanel({ guildId: ID, channelId: ID, deadline: deadline() })).toMatchObject({ ok: false, kind: "not_configured" });
  });

  it("file de notifications et notifications push", async () => {
    expect(await processNextDelivery({ owner: "test", resolver: vi.fn() as never })).toBeNull();
    expect(push.claim).not.toHaveBeenCalled();
    await sendUserWebPush("u1", { title: "non", body: "non", url: "/" });
    expect(push.findMany).not.toHaveBeenCalled();
    expect(push.sendNotification).not.toHaveBeenCalled();
  });

  it("crons, même avec le bon secret", () => {
    expect(checkCronAuth("secret", "Bearer secret")).toEqual({ ok: false, status: 503 });
  });
});

it("worker vocal : ne se connecte pas en isolated, et le serveur maison démarre sans lui", () => {
  const isolated = { ...voiceEnv, GAMENIGHT_RUNTIME_MODE: "isolated" };
  expect(voicePresenceWorkerConfig(isolated)).toBeNull();
  expect(voiceWorkerExpected(isolated)).toBe(false);
  for (const env of [voiceEnv, { ...voiceEnv, GAMENIGHT_RUNTIME_MODE: "primary" }]) {
    expect(voicePresenceWorkerConfig(env)).not.toBeNull();
    expect(voiceWorkerExpected(env)).toBe(true);
  }
});

describe("gardes : une nouvelle voie d'envoi ou un nouveau cron passe par la même règle", () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? files(path) : /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });
  const read = (path: string) => readFileSync(path, "utf8");

  it("chaque route cron ou backfill vérifie l'isolement", () => {
    const routes = [...files("src/app/api/cron"), ...files("src/app/api/backfill")].filter((path) => path.endsWith("route.ts"));
    expect(routes.length).toBeGreaterThan(15);
    expect(routes.filter((path) => !/verifyCronRequest\(|checkCronAuth\(|isVercelPreview\(/.test(read(path)))).toEqual([]);
  });

  it("aucun contrôle Preview écrit à la main, sauf le journal d'erreurs (écriture en base, aucun envoi)", () => {
    const direct = files("src").filter((path) => read(path).includes('process.env.VERCEL_ENV === "preview"'));
    expect(direct.map((path) => path.replaceAll("\\", "/"))).toEqual(["src/lib/error-log.ts"]);
  });

  it("aucune adresse vercel.app en dur dans le code", () => {
    expect(files("src").filter((path) => read(path).includes(".vercel.app"))).toEqual([]);
  });
});
