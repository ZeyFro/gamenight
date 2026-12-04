import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(), checkRateLimit: vi.fn(), generateBracket: vi.fn(), findUnique: vi.fn(), revalidatePath: vi.fn(),
  redirect: vi.fn((location: string) => { throw new Error(`REDIRECT:${location}`); }),
}));

vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/community-scoped-client", () => ({ getScopedPrisma: vi.fn(async () => ({ tournament: { findUnique: mocks.findUnique } })) }));
vi.mock("@/lib/prisma", () => ({ prisma: { game: { findUnique: vi.fn() }, user: { findMany: vi.fn() } } }));
vi.mock("@/lib/tournaments", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/tournaments")>()), generateBracket: mocks.generateBracket }));
vi.mock("@/lib/badges", () => ({ checkTournamentBadges: vi.fn() }));
vi.mock("@/lib/discord", () => ({ postToDiscord: vi.fn(), ACCENT_COLOR: 0 }));
vi.mock("@/lib/app-url", () => ({ resolveAbsoluteUrl: vi.fn() }));
vi.mock("@/lib/discord-bot-config", () => ({ getTournamentAnnounceConfig: vi.fn(() => null) }));
vi.mock("@/lib/tournament-announce", () => ({
  enqueueTournamentCreationDeliveries: vi.fn(), enqueueTournamentThreadMember: vi.fn(), resyncTournamentThreadMembers: vi.fn(),
}));

import { launchTournamentAction } from "./actions";

const form = () => { const fd = new FormData(); fd.set("tournamentId", "tournoi_1"); return fd; };
const tournament = (participants: number, maxPlayers = 8, format: "INDIVIDUAL" | "TEAMS" = "INDIVIDUAL") => ({
  createdById: "createur", status: "REGISTRATION", format, maxPlayers, participants: Array.from({ length: participants }, (_, index) => ({ userId: `u${index}` })),
});

describe("launchTournamentAction : jamais de POST 200 muet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({ id: "createur" });
    mocks.checkRateLimit.mockReturnValue(true);
  });

  it("2 inscrits sur 8 places : refus explicite (redirection avec le message de minimum), aucun tableau généré", async () => {
    mocks.findUnique.mockResolvedValue(tournament(2));
    await expect(launchTournamentAction(form())).rejects.toThrow("REDIRECT:/tournois/tournoi_1?error=launch_min");
    expect(mocks.generateBracket).not.toHaveBeenCalled();
  });

  it("4 inscrits sur 8 places : le tableau est généré", async () => {
    mocks.findUnique.mockResolvedValue(tournament(4));
    await launchTournamentAction(form());
    expect(mocks.generateBracket).toHaveBeenCalledWith("tournoi_1");
  });

  it("2 inscrits sur 4 places : le tableau est généré", async () => {
    mocks.findUnique.mockResolvedValue(tournament(2, 4));
    await launchTournamentAction(form());
    expect(mocks.generateBracket).toHaveBeenCalledTimes(1);
  });

  it("par équipes, nombre impair : refus explicite", async () => {
    mocks.findUnique.mockResolvedValue(tournament(5, 8, "TEAMS"));
    await expect(launchTournamentAction(form())).rejects.toThrow("error=launch_min");
    expect(mocks.generateBracket).not.toHaveBeenCalled();
  });

  it("un autre membre que le créateur reste ignoré sans révéler le minimum", async () => {
    mocks.findUnique.mockResolvedValue({ ...tournament(2), createdById: "autre" });
    await launchTournamentAction(form());
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.generateBracket).not.toHaveBeenCalled();
  });
});
