import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Case « Annoncer dans le salon des tournois » (décision du 28/11/2026, incident « [TEST] C001 tournoi ») :
 * décochée, la création n'écrit aucune intention Discord (bot) et n'appelle pas le webhook historique ;
 * cochée ou absente (ancien formulaire), le comportement historique est conservé.
 */
const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  redirect: vi.fn((location: string) => {
    throw new Error(`REDIRECT:${location}`);
  }),
  tournamentCreate: vi.fn(),
  postToDiscord: vi.fn(),
  enqueueCreation: vi.fn(),
  enqueueThreadMember: vi.fn(),
  resolveConfig: vi.fn(),
  requireBot: vi.fn(),
  tx: {} as Record<string, unknown>,
}));

vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: () => true }));
vi.mock("@/lib/shared-rate-limit", () => ({ checkSharedRateLimit: vi.fn(async () => true) }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { game: { findUnique: vi.fn(async () => ({ name: "Deadlock" })) }, user: { findMany: vi.fn(async () => []) } } }));
vi.mock("@/lib/community-scoped-client", () => ({ getScopedPrisma: vi.fn() }));
vi.mock("@/lib/creation-resume", () => ({ resumeCreation: vi.fn(async () => null) }));
vi.mock("@/lib/creation-intent", () => ({
  creationKey: vi.fn(() => "intention-0000000000001"),
  lockCreationMembers: vi.fn(),
  createOnce: vi.fn(async (_actor: string, _kind: string, _key: string, create: (tx: unknown) => Promise<unknown>) => ({
    result: await create(mocks.tx),
    replayed: false,
  })),
}));
vi.mock("@/lib/community-channels", () => ({
  pickCreationCommunityId: vi.fn(async () => "c1"),
  resolveTournamentAnnounceConfig: mocks.resolveConfig,
}));
vi.mock("@/lib/community-isolation", () => ({ isCommunityIsolationEnabled: () => false, communityMemberUserWhere: vi.fn(async () => ({})) }));
vi.mock("@/lib/community-announcement-required", () => ({ requireCommunityBotAnnouncement: mocks.requireBot }));
vi.mock("@/lib/tournaments", () => ({ generateBracket: vi.fn(), declareWinner: vi.fn(), cancelTournament: vi.fn(), deleteTournament: vi.fn() }));
vi.mock("@/lib/tournament-announce", () => ({
  enqueueTournamentCreationDeliveries: mocks.enqueueCreation,
  enqueueTournamentThreadMember: mocks.enqueueThreadMember,
  resyncTournamentThreadMembers: vi.fn(),
}));
vi.mock("@/lib/discord", () => ({ postToDiscord: mocks.postToDiscord, ACCENT_COLOR: 0 }));
vi.mock("@/lib/app-url", () => ({ resolveAbsoluteUrl: vi.fn(() => "https://exemple.test/tournois/t1") }));
vi.mock("@/lib/badges", () => ({ checkTournamentBadges: vi.fn() }));
vi.mock("@/lib/tournament-registration", () => ({ registerTournamentParticipant: vi.fn() }));
vi.mock("@/lib/tournament-unregistration", () => ({ unregisterTournamentParticipant: vi.fn() }));
vi.mock("@/lib/tournament-scores", () => ({ isTournamentScoresEnabled: () => false }));

import { createTournamentAction } from "./actions";

const BOT_CONFIG = { guildId: "553922938101825536", channelId: "1557465648748302336" };

function form(choice: "checked" | "unchecked" | "legacy"): FormData {
  const fd = new FormData();
  fd.set("creationKey", "intention-0000000000001");
  fd.set("name", "[TEST] C001 tournoi");
  fd.set("gameId", "game-1");
  fd.set("maxPlayers", "4");
  if (choice !== "legacy") fd.set("announceChoice", "1");
  if (choice === "checked") fd.set("announcePublicly", "on");
  return fd;
}

async function create(choice: "checked" | "unchecked" | "legacy") {
  await expect(createTournamentAction(form(choice))).rejects.toThrow("REDIRECT:/tournois/t1");
  return mocks.tournamentCreate.mock.calls[0][0].data as Record<string, unknown>;
}

describe("createTournamentAction — case « Annoncer dans le salon des tournois »", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({ id: "creator" });
    mocks.tx.tournament = { create: mocks.tournamentCreate };
    mocks.tournamentCreate.mockResolvedValue({ id: "t1" });
    mocks.postToDiscord.mockResolvedValue({ ok: true });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("bot d'annonce configuré", () => {
    beforeEach(() => {
      vi.stubEnv("DISCORD_BOT_TOURNAMENT_ANNOUNCE_ENABLED", "true");
      mocks.resolveConfig.mockResolvedValue(BOT_CONFIG);
    });

    it("cochée : annonce, fil et adhésion du créateur mis en file, destination figée", async () => {
      const data = await create("checked");
      expect(data).toMatchObject({ announceViaBot: true, discordGuildId: BOT_CONFIG.guildId, discordChannelId: BOT_CONFIG.channelId });
      expect(mocks.enqueueCreation).toHaveBeenCalledWith("t1", mocks.tx);
      expect(mocks.enqueueThreadMember).toHaveBeenCalledWith("t1", "creator", mocks.tx);
      expect(mocks.postToDiscord).not.toHaveBeenCalled();
    });

    it("décochée : aucune intention Discord, aucun webhook, aucune destination enregistrée", async () => {
      const data = await create("unchecked");
      expect(data).toMatchObject({ announceViaBot: false, discordGuildId: null, discordChannelId: null });
      expect(mocks.enqueueCreation).not.toHaveBeenCalled();
      expect(mocks.enqueueThreadMember).not.toHaveBeenCalled();
      expect(mocks.postToDiscord).not.toHaveBeenCalled();
      expect(mocks.resolveConfig).not.toHaveBeenCalled();
      expect(mocks.requireBot).not.toHaveBeenCalled();
    });

    it("ancien formulaire sans le marqueur : comportement historique (annonce)", async () => {
      const data = await create("legacy");
      expect(data).toMatchObject({ announceViaBot: true });
      expect(mocks.enqueueCreation).toHaveBeenCalledTimes(1);
    });
  });

  describe("sans bot (webhook historique de la communauté par défaut)", () => {
    beforeEach(() => {
      vi.stubEnv("DISCORD_BOT_TOURNAMENT_ANNOUNCE_ENABLED", "false");
      mocks.resolveConfig.mockResolvedValue(null);
    });

    it("cochée : webhook appelé, comme avant", async () => {
      await create("checked");
      expect(mocks.requireBot).toHaveBeenCalledWith("c1", false);
      expect(mocks.postToDiscord).toHaveBeenCalledTimes(1);
    });

    it("décochée : ni webhook ni exigence d'annonce bot (création possible sur un serveur sans salon configuré)", async () => {
      const data = await create("unchecked");
      expect(data).toMatchObject({ announceViaBot: false });
      expect(mocks.postToDiscord).not.toHaveBeenCalled();
      expect(mocks.requireBot).not.toHaveBeenCalled();
    });
  });
});
