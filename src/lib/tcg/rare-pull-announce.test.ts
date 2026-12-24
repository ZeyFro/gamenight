import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ post: vi.fn(), user: vi.fn() }));
vi.mock("@/lib/community-announce", () => ({ postToCommunity: mocks.post }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.user } } }));

import { webhookAllowedMentions } from "@/lib/discord";
import { announceRarePull, buildRarePullEmbed, rarePullToAnnounce } from "./rare-pull-announce";

const MYTHIC = { rarity: "MYTHIC", game: "Minecraft" } as const;
const SUMMIT = { rarity: "SUMMIT", game: "The Tower" } as const;
const LEGENDARY = { rarity: "LEGENDARY", game: "Minecraft" } as const;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("TCG_ENABLED", "true");
  vi.stubEnv("TCG_RARE_PULL_ANNOUNCE_ENABLED", "true");
  mocks.user.mockResolvedValue({ discordName: "ZeyFro" });
  mocks.post.mockResolvedValue({ ok: true });
});
afterEach(() => vi.unstubAllEnvs());

it.each([["TCG_RARE_PULL_ANNOUNCE_ENABLED", ""], ["TCG_RARE_PULL_ANNOUNCE_ENABLED", "TRUE"], ["TCG_ENABLED", ""]])("%s=%j : rien à annoncer", (name, value) => {
  vi.stubEnv(name, value);
  expect(rarePullToAnnounce([MYTHIC, SUMMIT])).toEqual([]);
});

it("seulement Mythique et Sommet, la plus rare d'abord", () => {
  expect(rarePullToAnnounce([LEGENDARY, MYTHIC, SUMMIT])).toEqual([SUMMIT, MYTHIC]);
  expect(rarePullToAnnounce([LEGENDARY])).toEqual([]);
});

it("texte exact des annonces", () => {
  expect(buildRarePullEmbed("ZeyFro", [MYTHIC])).toEqual({ title: "✨ Carte Mythique\u00a0!", description: "**ZeyFro** vient de tirer une carte **Mythique** (Minecraft) dans un booster.", color: 0xfa263e });
  expect(buildRarePullEmbed("ZeyFro", [SUMMIT])).toMatchObject({ title: "👑 Carte Sommet\u00a0!", description: "**ZeyFro** vient de tirer une carte **Sommet** (The Tower) dans un booster." });
  expect(buildRarePullEmbed("ZeyFro", [SUMMIT, { rarity: "MYTHIC", game: null }]).description).toBe("**ZeyFro** vient de tirer 2 cartes d'exception : **Sommet** (The Tower), **Mythique** dans un booster.");
});

it("aucun ping, même avec un pseudo piégé, et aucun texte hors de l'encart", async () => {
  mocks.user.mockResolvedValue({ discordName: "<@123456789012345678> @everyone\n# x" });
  await announceRarePull("u", "c", [MYTHIC]);
  expect(mocks.post).toHaveBeenCalledTimes(1);
  const [communityId, embed, ...rest] = mocks.post.mock.calls[0];
  expect(communityId).toBe("c");
  expect(rest).toEqual([]);
  expect(webhookAllowedMentions(embed.description)).toEqual({ parse: [] });
  expect(embed.description).not.toMatch(/<@|\n|(?<!\\)@/);
});

it("une panne d'annonce ne remonte jamais au joueur", async () => {
  mocks.post.mockRejectedValue(new Error("panne"));
  await expect(announceRarePull("u", "c", [MYTHIC])).resolves.toBeUndefined();
  mocks.post.mockResolvedValue({ ok: false, error: "not_configured" });
  await expect(announceRarePull("u", "c", [MYTHIC])).resolves.toBeUndefined();
});
