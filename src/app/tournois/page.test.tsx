import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  requireCommunity: vi.fn(),
  scope: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/community-picker", () => ({ requireCommunityChosen: mocks.requireCommunity }));
vi.mock("@/lib/community-isolation", () => ({
  communityIdFilter: () => ({}),
  resolveActiveCommunityScope: async () => "community-a",
  getIsolationScope: mocks.scope,
}));
vi.mock("@/lib/prisma", () => ({ prisma: { tournament: { findMany: mocks.findMany } } }));
vi.mock("@/lib/tournament-teams-rules", () => ({ isTournamentTeamsEnabled: () => true }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); },
  useRouter: () => ({ refresh: vi.fn() }),
}));

import Page from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockResolvedValue({ id: "viewer" });
  mocks.scope.mockResolvedValue("community-a");
  mocks.findMany.mockResolvedValue([]);
});

describe("liste de tournois d’équipes sur /tournois", () => {
  it("affiche le compteur en familles, renvoie vers la poule et ne propose aucune inscription individuelle", async () => {
    mocks.findMany.mockResolvedValue([{
      id: "team-cup-five",
      name: "Coupe des cinq",
      status: "DONE",
      format: "TEAMS",
      maxPlayers: 10,
      createdAt: new Date("2026-12-01T10:00:00Z"),
      game: { name: "Valheim", coverUrl: null },
      champion: null,
      championTeam: { name: "Équipe A" },
      participants: Array.from({ length: 10 }, (_, index) => ({ userId: `member-${index}` })),
      teamSettings: { maxTeams: 5, roundRobin: true },
      teamEntries: Array.from({ length: 5 }, (_, index) => ({ id: `entry-${index}` })),
      matches: [],
    }]);

    const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ tab: "termines" }) }));

    expect(html).toContain("5/5 familles");
    expect(html).toContain("Champion : Équipe A");
    expect(html).toContain("/tournois/equipes/team-cup-five");
    expect(html).not.toContain("10/10 joueurs");
    expect(html).not.toContain("S’inscrire");
    expect(html).not.toContain("Se désinscrire");
  });
});
