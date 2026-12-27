import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Réservations par identifiant : vérifiées dans discord-role-reserved.test.ts.
vi.mock("@/lib/discord-role-reserved-ids", () => ({ reservedSystemRoleIds: async () => new Set<string>() }));

const mocks = vi.hoisted(() => ({
  userFind: vi.fn(),
  listGuildRoles: vi.fn(),
  getGuildMemberRoles: vi.fn(),
  getSetupBot: vi.fn(),
  addGuildMemberRole: vi.fn(),
  removeGuildMemberRole: vi.fn(),
  shared: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.userFind } } }));
vi.mock("@/lib/shared-rate-limit", () => ({ checkSharedRateLimit: mocks.shared }));
vi.mock("@/lib/discord-rest", () => ({
  listGuildRoles: mocks.listGuildRoles,
  getGuildMemberRoles: mocks.getGuildMemberRoles,
  getSetupBot: mocks.getSetupBot,
  addGuildMemberRole: mocks.addGuildMemberRole,
  removeGuildMemberRole: mocks.removeGuildMemberRole,
}));

import {
  adminSelectableRoles,
  applyGameRoleChoices,
  computeGameRoleWhitelist,
  isProposableGameRole,
  loadGameRolesView,
  rolesUnderGamesSeparator,
} from "./discord-game-roles";

const G = "111111111111111111";
const id = (n: number) => `22222222222222${String(n).padStart(4, "0")}`;
const role = (n: number, name: string, position: number, extra: Partial<{ permissions: string; managed: boolean }> = {}) => ({
  id: id(n),
  name,
  position,
  permissions: "0",
  managed: false,
  ...extra,
});

// Du plus haut au plus bas : staff, bot, prestige, séparateur JEUX, jeux, séparateur suivant, hors jeux.
const ROLES = [
  role(1, "Admin", 50, { permissions: "8" }),
  role(2, "Modérateur", 49, { permissions: "4" }),
  role(3, "GameNight", 48, { permissions: "268435456", managed: true }),
  role(4, "Prestige Or", 40),
  role(5, "Booster", 39),
  role(10, "━━ JEUX ━━", 30),
  role(11, "Minecraft", 29),
  role(12, "Deadlock", 28),
  role(13, "Casino", 27),
  role(14, "Gérant du jeu", 26, { permissions: "0" }),
  role(15, "Roulette VIP", 25, { permissions: "32" }),
  role(16, "Intégration", 24, { managed: true }),
  role(20, "━━ AUTRES ━━", 20),
  role(21, "Otaku", 19),
];
const BOT = { ok: true, data: { id: "bot", roles: [id(3)] } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DISCORD_ROLE_COMMAND_ENABLED", "true");
  mocks.userFind.mockResolvedValue({
    discordId: "333333333333333333",
    memberships: [{ community: { id: "c1", slug: "default", discordGuildId: G, gameRoleIds: [] } }],
  });
  mocks.shared.mockResolvedValue(true);
  mocks.listGuildRoles.mockResolvedValue({ ok: true, data: { roles: ROLES } });
  mocks.getGuildMemberRoles.mockResolvedValue({ ok: true, data: { roles: [id(11)] } });
  mocks.getSetupBot.mockResolvedValue(BOT);
  mocks.addGuildMemberRole.mockResolvedValue({ ok: true, data: { added: true } });
  mocks.removeGuildMemberRole.mockResolvedValue({ ok: true, data: { removed: true } });
});
afterEach(() => vi.unstubAllEnvs());

describe("liste blanche des rôles de jeu", () => {
  it("repli sur le séparateur : seuls les rôles de jeu sans permission sous « ━━ JEUX ━━ » jusqu'au séparateur suivant", () => {
    expect(rolesUnderGamesSeparator(ROLES).map((r) => r.name)).toEqual(["Minecraft", "Deadlock", "Casino", "Gérant du jeu", "Roulette VIP", "Intégration"]);
    expect(computeGameRoleWhitelist(ROLES, []).map((r) => r.name)).toEqual(["Casino", "Deadlock", "Minecraft"]);
  });

  it("jamais Admin, Modérateur, staff, prestige, booster, bot, géré, @everyone, séparateur, ni un rôle avec permission", () => {
    for (const refused of [ROLES[0], ROLES[1], ROLES[2], ROLES[3], ROLES[4], ROLES[5], ROLES[9], ROLES[10], ROLES[11]]) {
      expect(isProposableGameRole(refused), refused.name).toBe(false);
    }
    expect(isProposableGameRole({ id: id(99), name: "@everyone", position: 0, permissions: "0", managed: false })).toBe(false);
    expect(isProposableGameRole({ id: id(98), name: "Mudae", position: 3, permissions: "illisible", managed: false })).toBe(false);
    expect(isProposableGameRole(ROLES[6])).toBe(true);
  });

  it("liste configurée : seulement ces rôles, et un rôle configuré devenu dangereux disparaît", () => {
    const dangerous = ROLES.map((r) => (r.id === id(12) ? { ...r, permissions: "8" } : r));
    expect(computeGameRoleWhitelist(dangerous, [id(11), id(12), id(21), id(1)]).map((r) => r.name)).toEqual(["Minecraft", "Otaku"]);
    expect(adminSelectableRoles(ROLES).map((r) => r.name)).toEqual(["Minecraft", "Deadlock", "Casino", "Otaku"]);
  });
});

describe("lecture de l'état (page)", () => {
  it("coche selon Discord et désactive ce que le bot ne peut pas gérer", async () => {
    mocks.getSetupBot.mockResolvedValue({ ok: true, data: { id: "bot", roles: [id(12)] } }); // le bot est au rang 28
    const view = await loadGameRolesView("u1");
    expect(view).toMatchObject({ status: "ready", usesSeparator: true });
    if (view.status !== "ready") throw new Error("inattendu");
    expect(view.rows.map((r) => [r.name, r.owned, r.assignable])).toEqual([
      ["Casino", false, true],
      ["Deadlock", false, false],
      ["Minecraft", true, false],
    ]);
  });

  it("fonctionnalité éteinte (tout sauf exactement true) : aucun appel Discord", async () => {
    for (const value of ["", "TRUE", "1", "false"]) {
      vi.stubEnv("DISCORD_ROLE_COMMAND_ENABLED", value);
      expect(await loadGameRolesView("u1")).toEqual({ status: "disabled" });
    }
    expect(mocks.listGuildRoles).not.toHaveBeenCalled();
  });

  it("bot indisponible : message explicatif, pas de lignes", async () => {
    mocks.listGuildRoles.mockResolvedValue({ ok: false, kind: "not_configured", message: "x", retryable: false });
    const view = await loadGameRolesView("u1");
    expect(view.status).toBe("unavailable");
  });

  it("membre sans communauté active : état dédié, aucun appel Discord", async () => {
    mocks.userFind.mockResolvedValue({ discordId: "333333333333333333", memberships: [] });
    expect(await loadGameRolesView("u1")).toEqual({ status: "no_community" });
    expect(mocks.listGuildRoles).not.toHaveBeenCalled();
  });
});

describe("enregistrement", () => {
  it("n'ajoute et ne retire que ce qui a changé, avec un message par rôle", async () => {
    // Minecraft possédé, décoché → retrait ; Deadlock coché → ajout ; Casino inchangé.
    const result = await applyGameRoleChoices({ userId: "u1", listedIds: [id(11), id(12), id(13)], checkedIds: [id(12)] });
    expect(result).toEqual({
      ok: true,
      results: [
        { roleId: id(11), name: "Minecraft", outcome: "removed", message: "Rôle Minecraft retiré sur Discord." },
        { roleId: id(12), name: "Deadlock", outcome: "added", message: "Rôle Deadlock ajouté sur Discord." },
        { roleId: id(13), name: "Casino", outcome: "unchanged", message: "Rôle Casino : aucun changement." },
      ],
    });
    expect(mocks.removeGuildMemberRole).toHaveBeenCalledTimes(1);
    expect(mocks.removeGuildMemberRole).toHaveBeenCalledWith(expect.objectContaining({ guildId: G, userId: "333333333333333333", roleId: id(11) }));
    expect(mocks.addGuildMemberRole).toHaveBeenCalledTimes(1);
    expect(mocks.addGuildMemberRole).toHaveBeenCalledWith(expect.objectContaining({ roleId: id(12) }));
  });

  it("idempotent : ajouter un rôle déjà possédé, retirer un rôle absent = succès sans appel ni erreur", async () => {
    const result = await applyGameRoleChoices({ userId: "u1", listedIds: [id(11), id(12)], checkedIds: [id(11)] });
    expect(result).toMatchObject({ ok: true });
    if (!result.ok) throw new Error("inattendu");
    expect(result.results.every((r) => r.outcome === "unchanged")).toBe(true);
    expect(mocks.addGuildMemberRole).not.toHaveBeenCalled();
    expect(mocks.removeGuildMemberRole).not.toHaveBeenCalled();
  });

  it("refuse sans appel Discord un rôle hors liste, avec permission, géré, staff, prestige ou @everyone", async () => {
    for (const refused of [id(1), id(2), id(3), id(4), id(5), id(10), id(14), id(15), id(16), id(21), "999999999999999999"]) {
      const result = await applyGameRoleChoices({ userId: "u1", listedIds: [], checkedIds: [refused] });
      expect(result, refused).toMatchObject({ ok: true, results: [{ outcome: "refused" }] });
    }
    expect(mocks.addGuildMemberRole).not.toHaveBeenCalled();
    expect(mocks.removeGuildMemberRole).not.toHaveBeenCalled();
  });

  it("un identifiant malformé rejette la demande entière", async () => {
    expect(await applyGameRoleChoices({ userId: "u1", listedIds: ["../x"], checkedIds: [] })).toEqual({ ok: false, error: "Demande invalide : recharge la page." });
    expect(await applyGameRoleChoices({ userId: "u1", listedIds: [], checkedIds: [] })).toMatchObject({ ok: false });
    expect(mocks.listGuildRoles).not.toHaveBeenCalled();
  });

  it("membre non actif (aucune communauté) : refusé avant tout appel Discord et sans consommer de limite", async () => {
    mocks.userFind.mockResolvedValue({ discordId: "333333333333333333", memberships: [] });
    const result = await applyGameRoleChoices({ userId: "u1", listedIds: [id(12)], checkedIds: [id(12)] });
    expect(result).toMatchObject({ ok: false });
    expect(mocks.shared).not.toHaveBeenCalled();
    expect(mocks.listGuildRoles).not.toHaveBeenCalled();
    mocks.userFind.mockResolvedValue(null);
    expect(await applyGameRoleChoices({ userId: "u1", listedIds: [id(12)], checkedIds: [id(12)] })).toMatchObject({ ok: false });
  });

  it("limite partagée dépassée : refus, aucun appel Discord", async () => {
    mocks.shared.mockResolvedValue(false);
    const result = await applyGameRoleChoices({ userId: "u1", listedIds: [id(12)], checkedIds: [id(12)] });
    expect(result).toMatchObject({ ok: false });
    expect(mocks.shared).toHaveBeenCalledWith("u1", "gameRoles", expect.any(Object));
    expect(mocks.listGuildRoles).not.toHaveBeenCalled();
  });

  it("fonctionnalité éteinte : aucune lecture ni écriture", async () => {
    for (const value of ["", "TRUE", "false"]) {
      vi.stubEnv("DISCORD_ROLE_COMMAND_ENABLED", value);
      expect(await applyGameRoleChoices({ userId: "u1", listedIds: [id(12)], checkedIds: [id(12)] })).toMatchObject({ ok: false });
    }
    expect(mocks.userFind).not.toHaveBeenCalled();
    expect(mocks.addGuildMemberRole).not.toHaveBeenCalled();
  });

  it("une erreur Discord sur un rôle n'empêche pas les autres, et un rôle au-dessus du bot n'est pas appelé", async () => {
    mocks.addGuildMemberRole.mockResolvedValueOnce({ ok: false, kind: "auth_or_permission", message: "x", retryable: false });
    const result = await applyGameRoleChoices({ userId: "u1", listedIds: [id(11), id(12), id(13)], checkedIds: [id(12), id(13)] });
    if (!result.ok) throw new Error("inattendu");
    expect(result.results.map((r) => r.outcome)).toEqual(["removed", "error", "added"]);
    expect(result.results[1].message).toContain("Deadlock");

    vi.clearAllMocks();
    mocks.getSetupBot.mockResolvedValue({ ok: true, data: { id: "bot", roles: [id(13)] } });
    mocks.listGuildRoles.mockResolvedValue({ ok: true, data: { roles: ROLES } });
    mocks.getGuildMemberRoles.mockResolvedValue({ ok: true, data: { roles: [] } });
    mocks.userFind.mockResolvedValue({ discordId: "333333333333333333", memberships: [{ community: { id: "c1", slug: "default", discordGuildId: G, gameRoleIds: [] } }] });
    mocks.shared.mockResolvedValue(true);
    const high = await applyGameRoleChoices({ userId: "u1", listedIds: [id(11)], checkedIds: [id(11)] });
    expect(high).toMatchObject({ ok: true, results: [{ outcome: "error" }] });
    expect(mocks.addGuildMemberRole).not.toHaveBeenCalled();
  });

  it("la liste blanche est recalculée au moment de l'enregistrement : un rôle configuré devenu dangereux est refusé", async () => {
    mocks.userFind.mockResolvedValue({ discordId: "333333333333333333", memberships: [{ community: { id: "c1", slug: "default", discordGuildId: G, gameRoleIds: [id(12)] } }] });
    mocks.listGuildRoles.mockResolvedValue({ ok: true, data: { roles: ROLES.map((r) => (r.id === id(12) ? { ...r, permissions: "8" } : r)) } });
    const result = await applyGameRoleChoices({ userId: "u1", listedIds: [], checkedIds: [id(12)] });
    expect(result).toMatchObject({ ok: true, results: [{ outcome: "refused" }] });
    expect(mocks.addGuildMemberRole).not.toHaveBeenCalled();
  });
});
