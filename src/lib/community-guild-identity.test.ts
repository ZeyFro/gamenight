import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  community: { findMany: vi.fn(), update: vi.fn() },
  guild: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: { community: mocks.community } }));
vi.mock("@/lib/discord-rest", () => ({ getSetupGuild: mocks.guild }));

import { GUILD_IDENTITY_MAX, refreshCommunityGuildIdentities } from "./community-guild-identity";

// Échéance relative : une date fixe finit par passer et le rafraîchissement sort
// immédiatement sans rien vérifier (test devenu rouge le 04/12/2026).
const deadline = new Date(Date.now() + 60 * 60 * 1000);
const stored = (over: Record<string, unknown> = {}) => ({ id: "c1", name: "The Tower", iconHash: null, discordGuildId: "123456789012345678", ...over });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.community.update.mockResolvedValue({});
});

describe("A07 — icône et nom du serveur relus depuis Discord", () => {
  it("enregistre l'icône quand elle manque en base", async () => {
    mocks.community.findMany.mockResolvedValue([stored()]);
    mocks.guild.mockResolvedValue({ ok: true, data: { id: "123456789012345678", name: "The Tower", icon: "abc123" } });

    expect(await refreshCommunityGuildIdentities({ deadline })).toEqual({ checked: 1, updated: 1, failed: 0 });
    expect(mocks.community.update).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { name: "The Tower", iconHash: "abc123" },
    });
  });

  it("n'écrit rien quand rien n'a changé", async () => {
    mocks.community.findMany.mockResolvedValue([stored({ iconHash: "abc123" })]);
    mocks.guild.mockResolvedValue({ ok: true, data: { id: "123456789012345678", name: "The Tower", icon: "abc123" } });

    expect(await refreshCommunityGuildIdentities({ deadline })).toEqual({ checked: 1, updated: 0, failed: 0 });
    expect(mocks.community.update).not.toHaveBeenCalled();
  });

  it("suit une icône changée ou retirée côté Discord", async () => {
    mocks.community.findMany.mockResolvedValue([stored({ iconHash: "ancienne" })]);
    mocks.guild.mockResolvedValueOnce({ ok: true, data: { id: "g", name: "The Tower", icon: "nouvelle" } });
    await refreshCommunityGuildIdentities({ deadline });
    expect(mocks.community.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: { name: "The Tower", iconHash: "nouvelle" } }));

    mocks.guild.mockResolvedValueOnce({ ok: true, data: { id: "g", name: "The Tower", icon: null } });
    await refreshCommunityGuildIdentities({ deadline });
    expect(mocks.community.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: { name: "The Tower", iconHash: null } }));
  });

  it("une lecture Discord en échec n'écrit rien et n'interrompt pas les autres", async () => {
    mocks.community.findMany.mockResolvedValue([stored(), stored({ id: "c2", discordGuildId: "223456789012345678" })]);
    mocks.guild
      .mockResolvedValueOnce({ ok: false, kind: "network", message: "réseau", retryable: true })
      .mockResolvedValueOnce({ ok: true, data: { id: "2", name: "Autre", icon: "xyz" } });

    expect(await refreshCommunityGuildIdentities({ deadline })).toEqual({ checked: 2, updated: 1, failed: 1 });
    expect(mocks.community.update).toHaveBeenCalledTimes(1);
    expect(mocks.community.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "c2" } }));
  });

  it("ne lit que les communautés actives reliées à un serveur, dans une limite bornée", async () => {
    mocks.community.findMany.mockResolvedValue([]);
    await refreshCommunityGuildIdentities({ deadline });
    expect(mocks.community.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: "ACTIVE", discordGuildId: { not: null } },
      take: GUILD_IDENTITY_MAX,
    }));
  });
});
