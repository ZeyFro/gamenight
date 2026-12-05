import { describe, expect, it } from "vitest";
import { TEAM_SPACE_ALERT_GRACE_MS, TEAM_SPACE_ALERT_MESSAGES, decideTeamSpaceCaptainAlert } from "./team-space-captain-alert";

const base = { enabled: true, isCaptain: true, space: null, quotaFull: false, teamAgeMs: TEAM_SPACE_ALERT_GRACE_MS };

describe("alerte du capitaine : équipe sans salons privés", () => {
  it("quota atteint : prévient tout de suite et promet la création automatique", () => {
    const alert = decideTeamSpaceCaptainAlert({ ...base, quotaFull: true, teamAgeMs: 0 });
    expect(alert).toEqual({ reason: "quota", message: TEAM_SPACE_ALERT_MESSAGES.quota });
    expect(alert?.message).toContain("créé automatiquement dès qu’une place se libère");
  });

  it("erreur de création : seulement après le délai de grâce (création normale en cours avant)", () => {
    expect(decideTeamSpaceCaptainAlert({ ...base, teamAgeMs: TEAM_SPACE_ALERT_GRACE_MS - 1 })).toBeNull();
    expect(decideTeamSpaceCaptainAlert({ ...base })?.reason).toBe("error");
  });

  it("jamais pour un non-capitaine, fonctionnalité éteinte, ou équipe qui a déjà un espace (même archivé ou supprimé)", () => {
    expect(decideTeamSpaceCaptainAlert({ ...base, isCaptain: false, quotaFull: true })).toBeNull();
    expect(decideTeamSpaceCaptainAlert({ ...base, enabled: false, quotaFull: true })).toBeNull();
    for (const space of [{ archived: false, deletedAt: null }, { archived: true, deletedAt: null }, { archived: true, deletedAt: new Date(0) }]) {
      expect(decideTeamSpaceCaptainAlert({ ...base, space, quotaFull: true })).toBeNull();
    }
  });

  it("messages en français, sans jargon : ni variable d'environnement, ni limite Discord, ni identifiant", () => {
    for (const message of Object.values(TEAM_SPACE_ALERT_MESSAGES)) {
      expect(message).not.toMatch(/DISCORD_|[A-Z]{3,}_[A-Z_]+|250|500|rôle|quota|variable|erreur technique/i);
      expect(message).toContain("salons Discord privés");
    }
  });
});
