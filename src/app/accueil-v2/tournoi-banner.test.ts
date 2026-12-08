import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getActiveTournamentStatusLabel } from "@/lib/tournaments";

/**
 * Constat du 1/12/2026 (C043) : l'accueil v2 annonçait « Tournoi en cours : … » pour un tournoi
 * encore en INSCRIPTION, alors que `/tournois` le classait dans « À venir » et affichait
 * « Aucun tournoi en cours ». Les deux écrans parlaient donc de deux phases différentes.
 *
 * Règle voulue : `REGISTRATION` = « Inscriptions ouvertes » (onglet « À venir ») et
 * `IN_PROGRESS` = « Tournoi en cours » (onglet « En cours »). Le libellé vient d'une seule
 * fonction, partagée par les deux accueils et alignée sur le classement de `/tournois`.
 */
const read = (path: string) => readFileSync(path, "utf8");

describe("bannière de tournoi de l'accueil (C043)", () => {
  it("nomme la phase réelle : les inscriptions ne sont pas un tournoi en cours", () => {
    expect(getActiveTournamentStatusLabel("REGISTRATION")).toBe("Inscriptions ouvertes");
    expect(getActiveTournamentStatusLabel("IN_PROGRESS")).toBe("Tournoi en cours");
  });

  it("l'aperçu v2 utilise le libellé partagé, jamais un « Tournoi en cours » figé ; l'accueil à quatre blocs n'a plus de bannière", () => {
    const v2 = read("src/app/accueil-v2/page.tsx");
    expect(v2).toMatch(/getActiveTournamentStatusLabel\((?:d\.)?activeTournament\.status\)/);
    expect(v2).not.toMatch(/🏆\s*Tournoi en cours/);
    expect(read("src/app/page.tsx")).not.toMatch(/🏆\s*Tournoi en cours/);
  });

  it("/tournois range les inscriptions dans « À venir » et l'onglet « En cours » sur IN_PROGRESS", () => {
    const page = read("src/app/tournois/page.tsx");
    expect(page).toMatch(/"a-venir":\s*"REGISTRATION"/);
    expect(page).toMatch(/"en-cours":\s*"IN_PROGRESS"/);
    expect(read("src/app/tournois/empty-state.ts")).toContain('"Aucun tournoi en cours"');
  });
});
