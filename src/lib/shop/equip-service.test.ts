import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { inventory, save, equipLegacy, db } = vi.hoisted(() => ({
  inventory: vi.fn(),
  save: vi.fn(),
  equipLegacy: vi.fn(),
  db: {
    profileCustomization: { findUnique: vi.fn() },
    communityMemberStats: { findUnique: vi.fn() },
  },
}));
vi.mock("./inventory-service", () => ({ getShopInventory: inventory }));
vi.mock("@/lib/profile-customization", () => ({ saveCustomization: save }));
vi.mock("@/lib/xp-shop", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/xp-shop")>()), equipShopItem: equipLegacy }));
vi.mock("@/lib/community-scoped-client", () => ({ scopedPrismaForCommunityId: vi.fn(async () => db) }));

import { equipRotationCosmetic, getEquippedCosmetics, unequipRotationCosmetic } from "./equip-service";

const owns = (...ids: string[]) => inventory.mockResolvedValue({ enabled: true, items: ids.map((itemId) => ({ itemId, source: "ROTATION_PURCHASE", kind: "COSMETIC", acquiredAt: null })) });

describe("boutique tournante : équipement (service, base simulée)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("SHOP_ROTATION_ENABLED", "true");
    owns("name-aurora", "title-strategist");
    save.mockResolvedValue("saved");
    equipLegacy.mockResolvedValue("equipped");
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("interrupteur éteint : « disabled » sans lecture ni écriture", async () => {
    vi.stubEnv("SHOP_ROTATION_ENABLED", "");
    expect(await equipRotationCosmetic("u", "c", "name-aurora")).toBe("disabled");
    expect(await unequipRotationCosmetic("u", "c", "NAME_STYLE")).toBe("disabled");
    expect(await getEquippedCosmetics("u", "c")).toEqual({ enabled: false, equipped: [] });
    for (const mock of [inventory, save, equipLegacy, db.profileCustomization.findUnique, db.communityMemberStats.findUnique]) expect(mock).not.toHaveBeenCalled();
  });

  it("article inconnu ou identifiant vide : « invalid », aucune lecture", async () => {
    expect(await equipRotationCosmetic("u", "c", "absent")).toBe("invalid");
    expect(await equipRotationCosmetic("u", "c", "")).toBe("invalid");
    expect(inventory).not.toHaveBeenCalled();
  });

  it("non possédé : « not_owned », aucune écriture", async () => {
    expect(await equipRotationCosmetic("u", "c", "card-midnight")).toBe("not_owned");
    expect(await equipRotationCosmetic("u", "c", "color-mint")).toBe("not_owned");
    expect(save).not.toHaveBeenCalled();
    expect(equipLegacy).not.toHaveBeenCalled();
  });

  it("type de profil possédé : délègue à saveCustomization avec la colonne du type", async () => {
    expect(await equipRotationCosmetic("u", "c", "name-aurora")).toBe("equipped");
    expect(save).toHaveBeenCalledWith("u", "c", { nameStyleId: "name-aurora" }, expect.any(Date));
    expect(equipLegacy).not.toHaveBeenCalled();
  });

  it("article historique possédé : délègue à equipShopItem avec son type", async () => {
    expect(await equipRotationCosmetic("u", "c", "title-strategist")).toBe("equipped");
    expect(equipLegacy).toHaveBeenCalledWith("u", "c", "TITLE", "title-strategist");
    expect(save).not.toHaveBeenCalled();
  });

  it("traduit les statuts des mécanismes existants", async () => {
    save.mockResolvedValueOnce("disabled");
    expect(await equipRotationCosmetic("u", "c", "name-aurora")).toBe("disabled");
    save.mockResolvedValueOnce("not_owned");
    expect(await equipRotationCosmetic("u", "c", "name-aurora")).toBe("not_owned");
    save.mockResolvedValueOnce("showcase_locked");
    expect(await equipRotationCosmetic("u", "c", "name-aurora")).toBe("invalid");
    equipLegacy.mockResolvedValueOnce("unavailable");
    expect(await equipRotationCosmetic("u", "c", "title-strategist")).toBe("invalid");
    equipLegacy.mockResolvedValueOnce("busy");
    expect(await equipRotationCosmetic("u", "c", "title-strategist")).toBe("busy");
  });

  it("déséquiper : colonne du type à null (profil) ou equipShopItem(null) (historique) ; type inconnu refusé", async () => {
    expect(await unequipRotationCosmetic("u", "c", "FRAME_FX")).toBe("unequipped");
    expect(save).toHaveBeenCalledWith("u", "c", { frameFxId: null }, expect.any(Date));
    expect(await unequipRotationCosmetic("u", "c", "COLOR")).toBe("unequipped");
    expect(equipLegacy).toHaveBeenCalledWith("u", "c", "COLOR", null);
    expect(await unequipRotationCosmetic("u", "c", "FONT" as never)).toBe("invalid");
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("lecture : fusionne ProfileCustomization et equipped*Id, ignore les vides", async () => {
    db.profileCustomization.findUnique.mockResolvedValue({ nameStyleId: "name-aurora", cardThemeId: null, titleId: "ptitle-collector", showcaseBadgeIds: ["a"] });
    db.communityMemberStats.findUnique.mockResolvedValue({ equippedTitleId: "title-strategist", equippedFrameId: null, equippedColorId: "color-mint" });
    expect(await getEquippedCosmetics("u", "c")).toEqual({
      enabled: true,
      equipped: [
        { kind: "NAME_STYLE", itemId: "name-aurora" },
        { kind: "PROFILE_TITLE", itemId: "ptitle-collector" },
        { kind: "TITLE", itemId: "title-strategist" },
        { kind: "COLOR", itemId: "color-mint" },
      ],
    });
    db.profileCustomization.findUnique.mockResolvedValue(null);
    db.communityMemberStats.findUnique.mockResolvedValue(null);
    expect(await getEquippedCosmetics("u", "c")).toEqual({ enabled: true, equipped: [] });
  });
});
