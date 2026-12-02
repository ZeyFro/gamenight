import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * B01/C003 — la carte publique de #🎮・soirées doit naître au moment où le jeu est
 * retenu, pas seulement à la création de la soirée. Le testeur ne voyait aucune
 * annonce pour une soirée « Prévue » parce que les trois chemins de décision
 * (clôture du vote, tirage, choix de l'organisateur) n'appelaient pas
 * `syncSessionPublicCard`.
 *
 * Garde de câblage : la carte est branchée sur les TROIS transitions
 * `VOTING → SCHEDULED`, et la file reste la seule à parler à Discord.
 */
describe("carte publique de soirée (B01)", () => {
  const sessions = readFileSync("src/lib/sessions.ts", "utf8");

  it("déclenche la carte publique sur la clôture, le tirage et le choix du jeu", () => {
    const calls = sessions.match(/syncSessionPublicCard\(sessionId, tx, session\.communityId\)/g) ?? [];
    expect(calls).toHaveLength(3);
    expect(sessions).toContain("syncSessionPublicCard,");
  });

  it("ne poste jamais directement sur Discord depuis la transaction de décision", () => {
    // Aucun appel réseau dans `sessions.ts` : tout passe par la file de livraisons.
    expect(sessions).not.toContain("sendChannelMessage(");
    expect(sessions).not.toContain("fetch(\"https://discord.com");
  });
});
