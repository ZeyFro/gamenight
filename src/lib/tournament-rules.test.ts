import { describe, expect, it } from "vitest";
import { createTournamentSchema } from "./validations";

const base = { name: "Tournoi test", gameId: "game1", maxPlayers: "4", format: "INDIVIDUAL" };

describe("règles facultatives d'un tournoi", () => {
  it("accepte un texte, le nettoie, et traite l'absence ou le vide comme aucun règlement", () => {
    expect(createTournamentSchema.parse({ ...base, rules: "  Manches en BO3.  " }).rules).toBe("Manches en BO3.");
    expect(createTournamentSchema.parse(base).rules).toBeUndefined();
    expect(createTournamentSchema.parse({ ...base, rules: "   " }).rules).toBeUndefined();
  });

  it("refuse un règlement de plus de 1000 caractères", () => {
    expect(createTournamentSchema.safeParse({ ...base, rules: "x".repeat(1001) }).success).toBe(false);
    expect(createTournamentSchema.safeParse({ ...base, rules: "x".repeat(1000) }).success).toBe(true);
  });
});
