// A16 — garde de non-régression : les textes visibles ne réintroduisent pas
// les anglicismes corrigés (Hall of Fame, MVP, carry, Booster, Coop).
// Noms propres, noms de jeux et grades Tower (Régulars, Irregular, Ranker,
// High Ranker) restent hors champ : ils ne sont pas cherchés ici.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("A16 : textes visibles en français", () => {
  it("« Hall of Fame » et « Hall of Shame » deviennent « Panthéon »", () => {
    expect(read("src/app/tower/hall-of-fame/page.tsx")).toContain("Panthéon");
    expect(read("src/app/tower/hall-of-fame/page.tsx")).not.toContain("Hall of Fame");
    expect(read("src/app/profil/lore/page.tsx")).toContain("Panthéon du groupe");
    const musee = read("src/app/profil/lore/musee/page.tsx");
    expect(musee).toContain("Exploit — Panthéon");
    expect(musee).not.toContain("Hall of Fame");
    expect(musee).not.toContain("Hall of Shame");
    expect(read("src/lib/tower-season-announce-rules.ts")).not.toContain("Hall of Fame");
  });

  it("« MVP » devient « meilleur joueur » / « joueur du mois » dans les textes", () => {
    expect(read("src/app/guide/page.tsx")).not.toContain("(MVP,");
    expect(read("src/components/RecapWrapped.tsx")).not.toContain("MVP du mois");
    expect(read("src/components/RecapWrapped.tsx")).toContain("Joueur du mois");
    expect(read("src/components/SuperlativeCategoryForm.tsx")).not.toContain("MVP de la soirée");
  });

  it("« carry » devient « faire la différence » sur les pronostics", () => {
    expect(read("src/app/sessions/[id]/page.tsx")).not.toContain("va carry");
    expect(read("src/app/sessions/[id]/page.tsx")).toContain("Qui va faire la différence ?");
  });

  it("« Coop » devient « Coopératif » sur la fiche d'un jeu", () => {
    expect(read("src/app/jeux/[id]/page.tsx")).toContain(">Coopératif<");
  });

  it("« Booster » devient « soutien » dans les textes du bot et du site", () => {
    const commands = read("scripts/discord-commands.json");
    expect(commands).not.toContain("avantages Booster");
    expect(commands).toContain("avantages de soutien");
    expect(read("src/lib/discord-community-commands.ts")).not.toContain("avantages Booster");
    expect(read("src/lib/boost-perks.ts")).not.toContain("Statut Booster");
    expect(read("src/lib/boost-perks.ts")).toContain("Statut de soutien");
  });

  it("« tierlist » sorti du texte d'effacement du compte", () => {
    expect(read("src/app/profil/compte/page.tsx")).not.toContain("ta tierlist");
    expect(read("src/app/profil/compte/page.tsx")).toContain("ton classement de jeux");
  });

  it("l'administration et le classement n'affichent plus d'anglais résiduel", () => {
    const interdits: Array<[string, string[]]> = [
      ["src/components/admin/BadgesTab.tsx", ["Achievements automatiques"]],
      ["src/lib/badge-rarity.ts", ["Streak (jours)"]],
      ["src/components/admin/NettoyageTab.tsx", ["retry-safe", "snapshots"]],
      ["src/lib/storage-audit.ts", ["(ChatMessage.content est"]],
      ["src/components/admin/CommunitiesTab.tsx", ["store privé"]],
      ["src/lib/seed-messages.ts", ["{user} unlock"]],
      ["src/components/TowerRankBadge.tsx", ["      {rank}"]],
    ];
    for (const [path, mots] of interdits) {
      const texte = read(path);
      for (const mot of mots) expect(texte, `${path} : ${mot}`).not.toContain(mot);
    }
    const confidentialite = read("src/components/admin/ConfidentialiteTab.tsx");
    expect(confidentialite).toContain("Terminée");
    expect(confidentialite).toContain("Modification");
    expect(confidentialite).not.toContain("{entry.operation}");
    expect(read("src/lib/seed-messages.ts")).toContain("  BADGE_LIGHTNING_TEMPLATE,");
    expect(read("src/lib/message-template-rules.ts")).toContain("{user} débloque {badge_icon} {badge_name} ({rarity}) !");
  });
});
