import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  isPubliclyAnnounced,
  tournamentThreadName,
  tournamentVisibilityLabel,
} from "@/lib/tournament-visibility";

/**
 * C043 (décision de Maxime du 18/11/2026) : tournois solo ou équipes, publics ou
 * privés, par jeu. Un tournoi privé n'est jamais annoncé publiquement (fil privé
 * seulement) et l'annonce Discord est éditée à chaque inscription/désinscription
 * (compteur « inscrits / places »).
 */
describe("(C043) visibilité des tournois", () => {
  it("public = annoncé, privé = jamais annoncé publiquement", () => {
    expect(isPubliclyAnnounced("PUBLIC")).toBe(true);
    expect(isPubliclyAnnounced("PRIVATE")).toBe(false);
    // Défensif : une valeur absente (ancien tournoi) reste publique.
    expect(isPubliclyAnnounced(null)).toBe(true);
  });

  it("nomme le fil Discord de façon lisible et bornée", () => {
    expect(tournamentThreadName("Le Tournoi du Vendredi", "cmabc123456")).toBe("Tournoi — Le Tournoi du Vendredi");
    expect(tournamentThreadName("   ", "cmabc123456")).toBe("Tournoi — cmabc123");
    expect(tournamentThreadName("x".repeat(200), "cmabc123456").length).toBe(100);
  });

  it("étiquette la page du tournoi", () => {
    expect(tournamentVisibilityLabel("PRIVATE")).toContain("privé");
    expect(tournamentVisibilityLabel("PUBLIC")).toContain("public");
  });

  it("le formulaire propose public et privé, et l'action enregistre le choix", () => {
    const form = readFileSync("src/components/tournois/TournamentCreateForm.tsx", "utf8");
    expect(form).toContain('name="visibility"');
    expect(form).toContain('value="PUBLIC"');
    expect(form).toContain('value="PRIVATE"');

    const action = readFileSync("src/app/tournois/actions.ts", "utf8");
    expect(action).toContain("visibility,");
    expect(action).toContain("isPubliclyAnnounced(visibility)");
  });

  it("un tournoi privé n'est jamais annoncé et reçoit un fil privé", () => {
    const announce = readFileSync("src/lib/tournament-announce.ts", "utf8");
    expect(announce).toContain("!isPubliclyAnnounced(tournament.visibility)");
    expect(announce).toContain('kind: "create_private_thread"');
  });

  it("l'annonce est éditée à chaque inscription et désinscription", () => {
    expect(readFileSync("src/lib/tournament-registration.ts", "utf8")).toContain(
      "enqueueTournamentAnnounceUpdate(tournamentId, tx, { directMessages: false })"
    );
    expect(readFileSync("src/lib/tournament-unregistration.ts", "utf8")).toContain(
      "enqueueTournamentAnnounceUpdate(tournamentId, tx, { directMessages: false })"
    );
  });

  it("la migration ajoute la colonne avec le défaut PUBLIC", () => {
    const sql = readFileSync("prisma/migrations/20261130140000_tournament_visibility/migration.sql", "utf8");
    expect(sql).toContain("TournamentVisibility");
    expect(sql).toContain("DEFAULT 'PUBLIC'");
  });
});
