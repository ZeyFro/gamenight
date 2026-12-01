import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/message-templates", () => ({ pickMessageTemplate: vi.fn(async () => "texte") }));
vi.mock("@/lib/community-announce", () => ({ postToCommunity: vi.fn() }));

import { badgeUnlockedPayload } from "./discord-badge-unlocked";
import { badgeLabel } from "./visible-labels";

/**
 * A16 : le libellé d'un badge est traduit à l'affichage. L'annonce Discord utilisait le nom
 * stocké en base (« Community leader ») alors que `/profil/badges` affichait déjà
 * « Pilier de la communauté » : le même badge portait donc deux noms selon l'écran.
 */
const badge = (over: Partial<Parameters<typeof badgeUnlockedPayload>[0]> = {}) => ({
  name: "Community leader",
  icon: "🎤",
  description: "Créer 20 soirées.",
  rarity: "RARE" as const,
  ...over,
});

describe("annonce Discord d'un badge débloqué (A16)", () => {
  it("traduit le nom du badge dans le titre et dans la variable de message", () => {
    const { badgeName, embed } = badgeUnlockedPayload(badge());
    expect(badgeName).toBe("Pilier de la communauté");
    expect(embed.title).toBe("🎤 Pilier de la communauté");
    expect(embed.title).not.toContain("Community leader");
  });

  it("utilise exactement le libellé de l'application, pas une seconde table", () => {
    expect(badgeUnlockedPayload(badge()).badgeName).toBe(badgeLabel("Community leader"));
  });

  it("laisse intact un badge déjà en français et conserve la rareté", () => {
    const { badgeName, embed, rarity } = badgeUnlockedPayload(badge({ name: "Habitué", icon: "🔥", rarity: "COMMON" }));
    expect(badgeName).toBe("Habitué");
    expect(embed.title).toBe("🔥 Habitué");
    expect(rarity).toBe("Commun");
    expect(embed.fields?.[0]).toEqual({ name: "Rareté", value: "Commun", inline: true });
  });
});
