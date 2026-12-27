import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getCommunityTeamsCommunityId: vi.fn(),
  createCommunityTeam: vi.fn(),
  joinCommunityTeam: vi.fn(),
  leaveCommunityTeam: vi.fn(),
  setCommunityTeamRecruitment: vi.fn(),
}));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/community-teams", () => ({
  getCommunityTeamsCommunityId: mocks.getCommunityTeamsCommunityId,
  createCommunityTeam: mocks.createCommunityTeam,
  joinCommunityTeam: mocks.joinCommunityTeam,
  leaveCommunityTeam: mocks.leaveCommunityTeam,
  setCommunityTeamRecruitment: mocks.setCommunityTeamRecruitment,
}));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: () => true }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));

import { createCommunityTeamAction, joinCommunityTeamAction } from "./actions";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

describe("community team actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({ id: "member-1" });
    mocks.getCommunityTeamsCommunityId.mockResolvedValue("community-1");
    mocks.createCommunityTeam.mockResolvedValue("created");
    mocks.joinCommunityTeam.mockResolvedValue("joined");
  });

  it("denies unauthenticated and disabled-community access", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    await expect(joinCommunityTeamAction(form({ teamId: "team-1" }))).rejects.toThrow("REDIRECT:/");
    mocks.getCurrentUser.mockResolvedValue({ id: "member-1" });
    mocks.getCommunityTeamsCommunityId.mockResolvedValue(null);
    await expect(joinCommunityTeamAction(form({ teamId: "team-1" }))).rejects.toThrow("REDIRECT:/equipes?result=unavailable");
    expect(mocks.joinCommunityTeam).not.toHaveBeenCalled();
  });

  it("uses the member's active community and ignores a forged community id", async () => {
    await expect(createCommunityTeamAction(form({
      communityId: "foreign-community",
      name: "Expédition Valheim",
    }))).rejects.toThrow("REDIRECT:/equipes?result=created");
    expect(mocks.createCommunityTeam).toHaveBeenCalledWith(expect.objectContaining({ userId: "member-1", communityId: "community-1" }));
  });

  it("crée par le NOM seul : pas de jeu, valeurs par défaut de /equipe creer, champs forgés ignorés", async () => {
    await expect(createCommunityTeamAction(form({ name: "Les Veilleurs", gameId: "forge", maxMembers: "2", description: "forgée" })))
      .rejects.toThrow("REDIRECT:/equipes?result=created");
    expect(mocks.createCommunityTeam).toHaveBeenCalledWith({
      userId: "member-1", communityId: "community-1", gameId: null, name: "Les Veilleurs",
      description: "Famille créée depuis le site.", platform: "Multiplateforme", maxMembers: 50, recruitmentMode: "OPEN",
    });
  });

  it("refuse un nom invalide ou absent sans rien créer", async () => {
    for (const fields of [{ name: "ab" }, { name: "discord.gg/x" }, {} as Record<string, string>]) {
      await expect(createCommunityTeamAction(form(fields))).rejects.toThrow("REDIRECT:/equipes?result=invalid");
    }
    expect(mocks.createCommunityTeam).not.toHaveBeenCalled();
  });

  it("rejects malformed ids before invoking the join operation", async () => {
    await expect(joinCommunityTeamAction(form({ teamId: "" }))).rejects.toThrow("REDIRECT:/equipes?result=invalid");
    expect(mocks.joinCommunityTeam).not.toHaveBeenCalled();
  });
});
