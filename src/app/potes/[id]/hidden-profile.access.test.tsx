import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getPoteAccess: vi.fn(),
  findUser: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (location: string) => { throw new Error(`REDIRECT:${location}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/community-isolation", () => ({ getPoteAccess: mocks.getPoteAccess }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.findUser } } }));

import PoteLayout from "./layout";

describe("S02 — fiche d'un profil masqué", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({ id: "autre-membre" });
    mocks.getPoteAccess.mockResolvedValue("none");
  });

  it("renvoie un 404 indistinguable d'un profil absent sans charger ses données", async () => {
    await expect(PoteLayout({
      children: null,
      params: Promise.resolve({ id: "profil-masque" }),
    })).rejects.toThrow("NOT_FOUND");

    expect(mocks.getPoteAccess).toHaveBeenCalledWith("autre-membre", "profil-masque");
    expect(mocks.findUser).not.toHaveBeenCalled();
  });
});
