import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  requireCommunity: vi.fn(),
  getProjectsCommunityId: vi.fn(),
  listProjects: vi.fn(),
}));

vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/community-picker", () => ({ requireCommunityChosen: mocks.requireCommunity }));
vi.mock("@/lib/projects", () => ({
  getProjectsCommunityId: mocks.getProjectsCommunityId,
  listProjects: mocks.listProjects,
}));
vi.mock("@/lib/projects-rules", () => ({ projectOrganizerEnabled: () => true }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

import Page from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockResolvedValue({ id: "viewer" });
  mocks.getProjectsCommunityId.mockResolvedValue("community-a");
  mocks.listProjects.mockResolvedValue([]);
});

describe("porte du choix de communauté sur /projets", () => {
  it("redirige vers /serveurs?next=/projets quand requireCommunityChosen l'exige (plusieurs communautés sans choix)", async () => {
    mocks.requireCommunity.mockImplementation(() => {
      throw new Error("REDIRECT:/serveurs?next=%2Fprojets");
    });

    await expect(
      Page({ searchParams: Promise.resolve({}) })
    ).rejects.toThrow("REDIRECT:/serveurs?next=%2Fprojets");

    expect(mocks.requireCommunity).toHaveBeenCalledWith("viewer", "/projets");
    // La communauté par défaut n'a jamais dû être consultée : on s'arrête avant.
    expect(mocks.getProjectsCommunityId).not.toHaveBeenCalled();
  });

  it("affiche la liste des projets quand la communauté est résolue (un seul serveur ou choix déjà fait)", async () => {
    mocks.requireCommunity.mockResolvedValue(undefined);
    mocks.listProjects.mockResolvedValue([
      {
        id: "projet-1",
        name: "GЖou 500",
        organizerName: "Alice",
        gameName: null,
        acceptedCount: 1,
        maxEntries: null,
        endsAt: new Date("2026-12-20T10:00:00Z"),
        status: "OPEN",
        myEntry: null,
      },
    ]);

    const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));

    expect(mocks.requireCommunity).toHaveBeenCalledWith("viewer", "/projets");
    expect(html).toContain("GЖou 500");
  });
});
