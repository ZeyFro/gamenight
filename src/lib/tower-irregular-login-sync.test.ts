import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: vi.fn() }, membership: { findMany: vi.fn() } } }));
vi.mock("@/lib/discord-rest", () => ({ getGuildMemberRoles: vi.fn() }));
vi.mock("@/lib/tower-irregular-discord-sync", () => ({
  towerIrregularDiscordSyncEnabled: () => true,
  resolveTowerIrregularRoleId: vi.fn(),
  syncTowerIrregularFromDiscord: vi.fn(),
}));

import { syncTowerIrregularAtLogin } from "@/lib/tower-irregular-login-sync";

/**
 * C008 — relevé du 30/11 : le rôle Irregular est donné dans Discord, le site
 * doit suivre. Le cron `booster-sync` relit chaque membre par lots ; la
 * connexion applique le rôle immédiatement. L'application ne synchronise JAMAIS
 * les rôles Admin/Modérateur et n'écrit jamais sur Discord.
 */
const DISCORD_ID = "200000000000000001";
const GUILD = "100000000000000001";
const ROLE = "300000000000000001";

function deps(overrides: Record<string, unknown> = {}) {
  const sync = vi.fn(async () => "granted" as const);
  return {
    sync,
    value: {
      enabled: () => true,
      memberships: async () => [{ communityId: "c1", guildId: GUILD }],
      resolveRoleId: async () => ROLE,
      readRoles: vi.fn(async () => ({ ok: true, roles: [ROLE] })),
      sync,
      ...overrides,
    },
  };
}

describe("(C008) grade Irregular synchronisé à la connexion", () => {
  it("flag off : aucune lecture, aucun changement", async () => {
    const { value, sync } = deps({ enabled: () => false });
    expect(await syncTowerIrregularAtLogin({ userId: "u1", discordId: DISCORD_ID }, value)).toBe(0);
    expect(sync).not.toHaveBeenCalled();
    expect(value.readRoles).not.toHaveBeenCalled();
  });

  it("rôle présent : grade accordé ; rôle absent : grade retiré", async () => {
    const granted = deps();
    expect(await syncTowerIrregularAtLogin({ userId: "u1", discordId: DISCORD_ID }, granted.value)).toBe(1);
    expect(granted.sync).toHaveBeenCalledWith({ communityId: "c1", userId: "u1", hasRole: true }, expect.any(Date));

    const revoked = deps({ readRoles: vi.fn(async () => ({ ok: true, roles: ["un autre rôle"] })) });
    expect(await syncTowerIrregularAtLogin({ userId: "u1", discordId: DISCORD_ID }, revoked.value)).toBe(1);
    expect(revoked.sync).toHaveBeenCalledWith({ communityId: "c1", userId: "u1", hasRole: false }, expect.any(Date));
  });

  it("lecture Discord en échec : état inchangé, jamais un retrait sur doute", async () => {
    const { value, sync } = deps({ readRoles: vi.fn(async () => ({ ok: false, kind: "rate_limited" })) });
    expect(await syncTowerIrregularAtLogin({ userId: "u1", discordId: DISCORD_ID }, value)).toBe(0);
    expect(sync).not.toHaveBeenCalled();
  });

  it("role Discord introuvable ou pseudo Discord invalide : rien", async () => {
    const noRole = deps({ resolveRoleId: async () => null });
    expect(await syncTowerIrregularAtLogin({ userId: "u1", discordId: DISCORD_ID }, noRole.value)).toBe(0);
    const invalid = deps();
    expect(await syncTowerIrregularAtLogin({ userId: "u1", discordId: "pas-un-id" }, invalid.value)).toBe(0);
    expect(invalid.sync).not.toHaveBeenCalled();
  });

  it("ne synchronise que le grade Irregular, jamais Admin ou Modérateur, et n'écrit jamais sur Discord", () => {
    for (const path of ["src/lib/tower-irregular-login-sync.ts", "src/lib/tower-irregular-discord-sync.ts"]) {
      const source = readFileSync(path, "utf8");
      // Aucun appel d'écriture de rôle Discord : seule la table du grade Irregular change.
      expect(source).not.toMatch(/addGuildMemberRole|removeGuildMemberRole|createGuildRole\(/);
      expect(source).not.toMatch(/roles\/\$\{/);
    }
    const loginSync = readFileSync("src/lib/tower-irregular-login-sync.ts", "utf8");
    expect(loginSync).toContain("getGuildMemberRoles");
    // Le contrat est écrit noir sur blanc : Admin/Modérateur ne sont jamais synchronisés.
    expect(loginSync).toContain("rôles Admin ni Modérateur");
  });

  it("le cron de synchronisation est documenté à 15 minutes, par lots", () => {
    const doc = readFileSync("docs/CRONS.md", "utf8");
    expect(doc).toMatch(/15 min/);
    expect(doc).toMatch(/lots de 100/);
  });
});
