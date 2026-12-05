import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  rate: vi.fn(),
  findFirst: vi.fn(),
  update: vi.fn(),
  listGuildRoles: vi.fn(),
  record: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("@/lib/admin", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: mocks.rate }));
vi.mock("@/lib/prisma", () => ({ prisma: { community: { findFirst: mocks.findFirst, update: mocks.update } } }));
vi.mock("@/lib/discord-rest", () => ({ listGuildRoles: mocks.listGuildRoles, getGuildMemberRoles: vi.fn(), getSetupBot: vi.fn(), addGuildMemberRole: vi.fn(), removeGuildMemberRole: vi.fn() }));
vi.mock("@/lib/sensitive-operation-log", () => ({ recordSensitiveOperation: mocks.record }));

import { saveGameRoleListAction } from "./actions";

const id = (n: number) => `22222222222222${String(n).padStart(4, "0")}`;
const roles = [
  { id: id(1), name: "Admin", position: 9, permissions: "8", managed: false },
  { id: id(2), name: "Minecraft", position: 5, permissions: "0", managed: false },
  { id: id(3), name: "Deadlock", position: 4, permissions: "0", managed: false },
  { id: id(4), name: "Intégration", position: 3, permissions: "0", managed: true },
  { id: id(5), name: "Quête", position: 2, permissions: "32", managed: false },
];

function form(ids: string[], communityId = "c1") {
  const data = new FormData();
  data.append("communityId", communityId);
  for (const value of ids) data.append("role", value);
  return data;
}
async function run(data: FormData) {
  return saveGameRoleListAction(data).then(
    () => "no-redirect",
    (error: Error) => error.message,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({ id: "admin1" });
  mocks.rate.mockReturnValue(true);
  mocks.findFirst.mockResolvedValue({ id: "c1", discordGuildId: "111111111111111111" });
  mocks.listGuildRoles.mockResolvedValue({ ok: true, data: { roles } });
});

describe("saveGameRoleListAction (administration)", () => {
  it("non-admin : redirigé, rien n'est lu ni écrit", async () => {
    mocks.requireAdmin.mockResolvedValue(null);
    expect(await run(form([id(2)]))).toBe("REDIRECT:/");
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("enregistre des rôles existants sans permission et non gérés, et journalise", async () => {
    expect(await run(form([id(2), id(3), id(2)]))).toBe("REDIRECT:/admin/roles-de-jeu?c=c1&r=saved");
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: "c1" }, data: { gameRoleIds: [id(2), id(3)] } });
    expect(mocks.record).toHaveBeenCalledWith({ actorId: "admin1", action: "admin.game_roles", communityId: "c1", outcome: "saved" });
  });

  it("refuse TOUT l'enregistrement si un rôle a une permission, est géré, inexistant ou malformé", async () => {
    for (const bad of [id(1), id(4), id(5), "999999999999999999"]) {
      expect(await run(form([id(2), bad]))).toBe("REDIRECT:/admin/roles-de-jeu?c=c1&r=refused");
    }
    expect(await run(form(["pas-un-id"]))).toContain("r=invalid");
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ outcome: "refused" }));
  });

  it("liste vide = retour au séparateur, sans appel Discord", async () => {
    expect(await run(form([]))).toContain("r=reset");
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: "c1" }, data: { gameRoleIds: [] } });
    expect(mocks.listGuildRoles).not.toHaveBeenCalled();
  });

  it("Discord illisible : rien n'est écrit", async () => {
    mocks.listGuildRoles.mockResolvedValue({ ok: false, kind: "not_configured", message: "x", retryable: false });
    expect(await run(form([id(2)]))).toContain("r=discord");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("communauté inactive ou sans serveur : refus ; limite de débit : refus", async () => {
    mocks.findFirst.mockResolvedValue(null);
    expect(await run(form([id(2)]))).toContain("r=unavailable");
    mocks.rate.mockReturnValue(false);
    expect(await run(form([id(2)]))).toContain("r=rate");
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
