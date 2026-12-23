import { describe, expect, it } from "vitest";
import { buildIdentity, tryOn } from "./identity";

const identity = buildIdentity({ user: { discordName: "Moi", discordAvatar: null, bannerUrl: null, xpLifetime: 0 }, presentation: null, equipped: null });

describe("identité et essayage", () => {
  it("part du titre de niveau, puis du titre acheté", () => {
    expect(identity.level).toBe(1);
    expect(identity.title).not.toBe("");
    expect(buildIdentity({ user: { discordName: "Moi", discordAvatar: null, bannerUrl: null, xpLifetime: 0 }, presentation: null, equipped: { TITLE: { value: "Stratège" }, COLOR: { value: "#34d399" } } })).toMatchObject({ title: "Stratège", color: "#34d399" });
  });

  it("essaie un article sans modifier l'identité d'origine", () => {
    const before = structuredClone(identity);
    expect(tryOn(identity, { itemId: "name-aurora", cosmeticKind: "NAME_STYLE", value: null }).presentation?.nameStyle?.id).toBe("name-aurora");
    expect(tryOn(identity, { itemId: "ptitle-collector", cosmeticKind: "PROFILE_TITLE", value: null }).title).toBe("Collectionneur");
    expect(tryOn(identity, { itemId: "color-ice", cosmeticKind: "COLOR", value: "#38bdf8" }).color).toBe("#38bdf8");
    expect(identity).toEqual(before);
  });

  it("ignore un article inconnu", () => {
    expect(tryOn(identity, { itemId: "inconnu", cosmeticKind: "FRAME_FX", value: null })).toBe(identity);
  });
});
