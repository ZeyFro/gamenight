import { beforeEach, describe, expect, it, vi } from "vitest";

/** Plafond de 5 tournois par jour (audit 1.14) pour les tournois par équipes : message clair, redirection vers la liste. */
const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  checkRateLimit: vi.fn(),
  redirect: vi.fn((location: string) => {
    throw new Error(`REDIRECT:${location}`);
  }),
  createTeamTournament: vi.fn(),
  getCommunityId: vi.fn(),
}));

vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/tournament-teams", () => ({
  createTeamTournament: mocks.createTeamTournament,
  getTournamentTeamsCommunityId: mocks.getCommunityId,
  enterTeamInTournament: vi.fn(),
  inviteTeamToTournament: vi.fn(),
  launchTeamTournament: vi.fn(),
  leaveTeamTournament: vi.fn(),
  resolveMatchByReferee: vi.fn(),
  submitMatchReport: vi.fn(),
}));

import { createTeamTournamentAction } from "./actions";

function form(): FormData {
  const fd = new FormData();
  fd.set("name", "Coupe d'équipes");
  fd.set("gameId", "game-1");
  fd.set("maxTeams", "4");
  fd.set("creationKey", "tentative-de-test-0001");
  return fd;
}

describe("createTeamTournamentAction — plafond de tournois par jour", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({ id: "organizer" });
    mocks.getCommunityId.mockResolvedValue("c1");
    mocks.checkRateLimit.mockReturnValue(true);
  });

  it("au-delà du plafond : redirection vers la liste avec le code de quota", async () => {
    mocks.createTeamTournament.mockResolvedValue({ result: "daily_limit" });
    await expect(createTeamTournamentAction(form())).rejects.toThrow("REDIRECT:/tournois/equipes?result=quota_tournois_jour");
  });

  it("sous le plafond : comportement inchangé (tournoi créé)", async () => {
    mocks.createTeamTournament.mockResolvedValue({ result: "created", tournamentId: "t9" });
    await expect(createTeamTournamentAction(form())).rejects.toThrow("REDIRECT:/tournois/equipes/t9?result=created");
  });
});

describe("createTeamTournamentAction — fin des inscriptions saisie à l’heure de Paris (#1238)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({ id: "organizer" });
    mocks.getCommunityId.mockResolvedValue("c1");
    mocks.checkRateLimit.mockReturnValue(true);
    mocks.createTeamTournament.mockResolvedValue({ result: "created", tournamentId: "t9" });
  });

  // La tâche compare `registrationClosesAt` à `new Date()` : c'est un vrai instant qui doit être enregistré.
  it.each([
    ["été (UTC+2)", "2027-07-14", "2027-07-14T19:14:00.000Z"],
    ["hiver (UTC+1)", "2027-01-14", "2027-01-14T20:14:00.000Z"],
  ])("%s : 21:14 à Paris est enregistré comme l’instant réel", async (_saison, closesDate, expected) => {
    const fd = form();
    fd.set("closesDate", closesDate);
    fd.set("closesTime", "21:14");
    await expect(createTeamTournamentAction(fd)).rejects.toThrow("result=created");
    expect(mocks.createTeamTournament.mock.calls[0][2].registrationClosesAt.toISOString()).toBe(expected);
  });
});
