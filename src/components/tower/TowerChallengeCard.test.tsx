import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TowerChallengeCard } from "./TowerChallengeCard";

const expiresAt = new Date("2026-12-05T13:00:00Z"); // 14h00 à Paris

describe("TowerChallengeCard", () => {
  it("défi lié à un jeu : jeu, titre, objectif, preuve, récompense et échéance dans l'ordre, sans jargon", () => {
    const html = renderToStaticMarkup(<TowerChallengeCard
      title="🎮 Lance : Among Us — Gagne une partie en imposteur"
      instructions="Gagne une partie en tant qu'imposteur."
      rewardFloors={2}
      expiresAt={expiresAt}
      statusLabel="À réaliser"
      expired={false}
      measureKind={null}
      proofCode="TWR-AB12"
      proofChannelHref="https://discord.com/channels/1/2"
    />);

    const order = ["🎮 Lance : Among Us", "Gagne une partie en imposteur", "Objectif :", "Comment le prouver :",
      "Code de preuve", "+2 étages", "Échéance :", "Je l’ai fait"];
    let lastIndex = -1;
    for (const needle of order) {
      const index = html.indexOf(needle);
      expect(index, `« ${needle} » doit apparaître`).toBeGreaterThan(-1);
      expect(index, `« ${needle} » doit venir après les éléments précédents`).toBeGreaterThan(lastIndex);
      lastIndex = index;
    }
    // Le préfixe jeu posé par le moteur d'attribution n'est jamais dupliqué.
    expect(html.split("🎮 Lance :")).toHaveLength(2);
    // Aucun identifiant technique brut visible au membre.
    expect(html).not.toContain("measureKind");
    expect(html).not.toContain("rewardFloors");
    expect(html).not.toContain("attemptId");
  });

  it("défi mesuré Steam : badge informatif, aucun bouton de dépôt de preuve", () => {
    const html = renderToStaticMarkup(<TowerChallengeCard
      title="Débloque un succès"
      instructions="Débloque le succès « Premier pas »."
      rewardFloors={1}
      expiresAt={expiresAt}
      statusLabel="À réaliser"
      expired={false}
      measureKind="STEAM_ACHIEVEMENT"
      proofCode={null}
      proofChannelHref="https://discord.com/channels/1/2"
    />);
    expect(html).toContain("Vérifié automatiquement par Steam");
    expect(html).not.toContain("Je l’ai fait");
  });

  it("défi legacy sans jeu associé (ancien catalogue) : icône générique, aucun crash, aucune jaquette", () => {
    const html = renderToStaticMarkup(<TowerChallengeCard
      title="Invente une recette"
      instructions="Invente une recette."
      rewardFloors={1}
      expiresAt={expiresAt}
      statusLabel="À réaliser"
      expired={false}
      measureKind={null}
      proofCode={null}
      game={null}
      proofChannelHref={null}
    />);
    expect(html).toContain("Invente une recette");
    expect(html).not.toContain("🎮 Lance :");
    expect(html).not.toContain("<img");
    // Aucun lien d'action si aucun salon Discord n'est configuré : pas de bouton cassé.
    expect(html).not.toContain("Je l’ai fait");
  });

  it("défi expiré : aucun bouton d'action, pas de code de preuve affiché", () => {
    const html = renderToStaticMarkup(<TowerChallengeCard
      title="🎮 Lance : Rocket League — Marque un but"
      instructions="Marque un but."
      rewardFloors={1}
      expiresAt={expiresAt}
      statusLabel="Expiré"
      expired
      measureKind={null}
      proofCode="TWR-AB12"
      proofChannelHref="https://discord.com/channels/1/2"
    />);
    expect(html).toContain("Expiré le");
    expect(html).not.toContain("Code de preuve");
    expect(html).not.toContain("Je l’ai fait");
    expect(html).not.toContain("Vérifié automatiquement par Steam");
  });
});
