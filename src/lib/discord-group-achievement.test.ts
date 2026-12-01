import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/community-announce", () => ({ postToCommunity: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ createNotifications: vi.fn() }));

import { groupAchievementAnnouncement } from "./discord-group-achievement";
import { groupAchievementLabel } from "./visible-labels";

/**
 * A16 : le libellé d'un trophée de groupe est traduit à l'affichage. L'annonce Discord et le
 * centre de notifications utilisaient le nom stocké (« Squad », « Century », « Full House »)
 * alors que l'accueil et `/profil/lore` affichaient déjà la version française.
 */
describe("annonce d'un trophée de groupe (A16)", () => {
  it("traduit « Squad » en « Escouade » dans le titre Discord et la notification", () => {
    const { label, notificationTitle, embed } = groupAchievementAnnouncement({
      key: "squad",
      name: "Squad",
      icon: "🤝",
      description: "Soirée à 5.",
    });
    expect(label).toBe("Escouade");
    expect(notificationTitle).toBe("🤝 Escouade");
    expect(embed.title).toBe("🤝 Trophée débloqué : Escouade !");
    expect(embed.title).not.toContain("Squad");
  });

  it("traduit « Century » et « Full House » comme l'application", () => {
    expect(groupAchievementAnnouncement({ key: "century", name: "Century", icon: "💯", description: "100 soirées." }).label)
      .toBe("Centenaire");
    expect(groupAchievementAnnouncement({ key: "full-house", name: "Full House", icon: "🏠", description: "Tout le monde." }).label)
      .toBe("Tout le groupe");
  });

  it("utilise la même table que l'application et laisse intact un nom déjà français", () => {
    const fr = { key: "premiere-soiree", name: "Première soirée", icon: "🎮", description: "1 soirée jouée." };
    expect(groupAchievementAnnouncement(fr).label).toBe("Première soirée");
    expect(groupAchievementAnnouncement(fr).label).toBe(groupAchievementLabel(fr));
  });
});
