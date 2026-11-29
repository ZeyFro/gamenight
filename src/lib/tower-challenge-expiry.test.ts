import { describe, expect, it } from "vitest";
import { expiredSoloChallengeMessage, isChallengeExpired } from "./tower-challenge-expiry";

const H = 3_600_000;
const assignedAt = new Date("2026-11-27T13:49:00Z");
const expiresAt = new Date(assignedAt.getTime() + 48 * H);

describe("expiration paresseuse des défis (lecture seule, aucun état en base)", () => {
  it("avant l'échéance : à réaliser ; à l'instant exact et après : expiré", () => {
    const attempt = { status: "ASSIGNED", expiresAt };
    expect(isChallengeExpired(attempt, new Date(expiresAt.getTime() - 1))).toBe(false);
    expect(isChallengeExpired(attempt, expiresAt)).toBe(true);
    expect(isChallengeExpired(attempt, new Date(expiresAt.getTime() + 7 * H))).toBe(true);
  });
  it("seule une tentative ASSIGNED peut être « expirée » : en vote, réussie ou refusée, l'échéance ne change rien", () => {
    for (const status of ["SUBMITTED", "APPROVED", "REJECTED"]) expect(isChallengeExpired({ status, expiresAt }, new Date(expiresAt.getTime() + H))).toBe(false);
  });
  it("prochain défi : règle de 12 h depuis la dernière attribution, au-delà il est disponible tout de suite", () => {
    const within = new Date(assignedAt.getTime() + 6 * H);
    expect(expiredSoloChallengeMessage(assignedAt, within)).toMatch(/^Ton prochain défi est disponible à partir du .+ \(Paris\), 12 heures après le précédent\.$/);
    const after = new Date(assignedAt.getTime() + 12 * H);
    expect(expiredSoloChallengeMessage(assignedAt, after)).toBe("Ton prochain défi est disponible : choisis-en un avec /tower defi sur Discord.");
    // Un défi expiré depuis des jours : disponible immédiatement.
    expect(expiredSoloChallengeMessage(assignedAt, new Date(expiresAt.getTime() + 7 * H))).toContain("choisis-en un avec /tower defi");
  });
});
