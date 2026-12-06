import { beforeEach, describe, expect, it, vi } from "vitest";

const { findMany, upsert, update, transaction, findUnique, createMany } = vi.hoisted(() => ({
  findUnique: vi.fn(),
  createMany: vi.fn(),
  findMany: vi.fn(),
  upsert: vi.fn(),
  update: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    userNotificationPreference: { findMany, upsert, createMany },
    user: { update, findUnique },
    $transaction: transaction,
  },
}));

import {
  filterUsersByNotificationPreference,
  isAvailableNotificationCategory,
  isPersonalNotificationEnabled,
  setOwnNotificationPreference,
} from "./notification-preferences";

describe("notification-preferences", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findMany.mockResolvedValue([]);
    upsert.mockReturnValue({ operation: "upsert" });
    update.mockReturnValue({ operation: "update" });
    findUnique.mockResolvedValue({ silenceReminders: false });
    createMany.mockResolvedValue({ count: 3 });
    transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
      user: { update, findUnique },
      userNotificationPreference: { upsert, createMany },
    }));
  });

  it("sans ligne catégorielle, conserve exactement silenceReminders", () => {
    expect(isPersonalNotificationEnabled({ silenceReminders: false }, "SESSION")).toBe(true);
    expect(isPersonalNotificationEnabled({ silenceReminders: true }, "SESSION")).toBe(false);
    expect(isPersonalNotificationEnabled({ silenceReminders: true }, "ROULETTE")).toBe(false);
  });

  it("une ligne catégorielle est prioritaire sur le champ legacy", () => {
    expect(
      isPersonalNotificationEnabled(
        { silenceReminders: true, notificationPreferences: [{ category: "SESSION", enabled: true }] },
        "SESSION"
      )
    ).toBe(true);
    expect(
      isPersonalNotificationEnabled(
        { silenceReminders: false, notificationPreferences: [{ category: "ROULETTE", enabled: false }] },
        "ROULETTE"
      )
    ).toBe(false);
  });

  it("valide uniquement les catégories réellement opérationnelles", () => {
    expect(isAvailableNotificationCategory("SESSION")).toBe(true);
    expect(isAvailableNotificationCategory("ROULETTE")).toBe(true);
    // V2 (tournois) — mentions désormais réellement appliquées par
    // tournament-announce.ts (SEND initial), donc proposée comme les deux
    // autres depuis ce chantier.
    expect(isAvailableNotificationCategory("TOURNAMENT")).toBe(true);
    expect(isAvailableNotificationCategory("__proto__")).toBe(false);
  });

  it("conserve les récompenses personnelles par défaut même si les rappels legacy sont silencieux", () => {
    const rewardCategory = "REWARD" as Parameters<typeof isPersonalNotificationEnabled>[1];
    expect(isPersonalNotificationEnabled({ silenceReminders: true }, rewardCategory)).toBe(true);
    expect(isPersonalNotificationEnabled({ silenceReminders: false, notificationPreferences: [{ category: rewardCategory, enabled: false }] }, rewardCategory)).toBe(false);
    expect(isAvailableNotificationCategory("REWARD")).toBe(true);
  });

  it("filtre les destinataires sélectionnés sans pouvoir en réintroduire un autre", async () => {
    findMany.mockResolvedValue([
      { userId: "refuse", enabled: false },
      { userId: "accepte-malgre-legacy", enabled: true },
    ]);
    const candidates = [
      { id: "refuse", silenceReminders: false },
      { id: "accepte-malgre-legacy", silenceReminders: true },
      { id: "legacy-refuse", silenceReminders: true },
    ];

    await expect(filterUsersByNotificationPreference(candidates, "SESSION")).resolves.toEqual([
      candidates[1],
    ]);
    expect(findMany).toHaveBeenCalledWith({
      where: { userId: { in: candidates.map((user) => user.id) }, category: "SESSION" },
      select: { userId: true, enabled: true },
    });
  });

  it("écrit uniquement pour l'identité authentifiée et synchronise le legacy des soirées", async () => {
    await setOwnNotificationPreference("session-user", "SESSION", false);
    expect(upsert).toHaveBeenCalledWith({
      where: { userId_category: { userId: "session-user", category: "SESSION" } },
      create: { userId: "session-user", category: "SESSION", enabled: false },
      update: { enabled: false },
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: "session-user" },
      data: { silenceReminders: true },
    });
    // Les autres familles sont figées (activées) avant le miroir legacy : elles ne sont pas coupées avec les soirées.
    expect(createMany).toHaveBeenCalledWith({
      data: ["ROULETTE", "TOURNAMENT", "INSTANT_SESSION"].map((category) => ({ userId: "session-user", category, enabled: true })),
      skipDuplicates: true,
    });
  });

  it("rallumer les soirées ne fige rien et ne touche que SESSION et le miroir", async () => {
    await setOwnNotificationPreference("session-user", "SESSION", true);
    expect(createMany).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith({ where: { id: "session-user" }, data: { silenceReminders: false } });
  });

  it("rend les roulettes indépendantes sans modifier silenceReminders", async () => {
    await setOwnNotificationPreference("session-user", "ROULETTE", true);
    expect(upsert).toHaveBeenCalledOnce();
    expect(update).not.toHaveBeenCalled();
    expect(createMany).not.toHaveBeenCalled();
  });

  it("V2 — rend les tournois indépendants sans modifier silenceReminders (même traitement que ROULETTE)", async () => {
    await setOwnNotificationPreference("session-user", "TOURNAMENT", false);
    expect(upsert).toHaveBeenCalledWith({
      where: { userId_category: { userId: "session-user", category: "TOURNAMENT" } },
      create: { userId: "session-user", category: "TOURNAMENT", enabled: false },
      update: { enabled: false },
    });
    expect(update).not.toHaveBeenCalled();
  });

  it("V2 — sans ligne catégorielle TOURNAMENT, conserve exactement silenceReminders (même repli que SESSION/ROULETTE)", () => {
    expect(isPersonalNotificationEnabled({ silenceReminders: true }, "TOURNAMENT")).toBe(false);
    expect(isPersonalNotificationEnabled({ silenceReminders: false }, "TOURNAMENT")).toBe(true);
  });
});
