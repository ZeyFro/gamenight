import { describe, expect, it } from "vitest";
import {
  TEAM_REJOIN_WAIT_MS, cooldownResultMessage, formatTeamCooldownEnd, parseCooldownParam, teamCooldownEnd, teamCooldownMessage,
} from "./team-cooldown";

describe("délai d'équipe : date de fin", () => {
  it("formate la fin en français, fuseau Europe/Paris (hiver : UTC+1)", () => {
    // 2026-12-07 20:00 UTC = lundi 7 décembre 21:00 à Paris.
    expect(formatTeamCooldownEnd(new Date(Date.UTC(2026, 11, 7, 20, 0)))).toBe("lun. 7 déc. à 21:00");
  });

  it("formate la fin en heure d'été (UTC+2) et sur minuit sans « 24:00 »", () => {
    expect(formatTeamCooldownEnd(new Date(Date.UTC(2026, 6, 14, 19, 5)))).toBe("mar. 14 juil. à 21:05");
    expect(formatTeamCooldownEnd(new Date(Date.UTC(2026, 11, 7, 23, 30)))).toBe("mar. 8 déc. à 00:30");
  });

  it("calcule la fin à 7 jours après le départ, null sans départ ou une fois écoulé", () => {
    const left = new Date(Date.UTC(2026, 11, 1, 20, 0));
    const end = teamCooldownEnd(left, left.getTime() + 60_000);
    expect(end?.getTime()).toBe(left.getTime() + TEAM_REJOIN_WAIT_MS);
    expect(teamCooldownEnd(left, left.getTime() + TEAM_REJOIN_WAIT_MS)).toBeNull();
    expect(teamCooldownEnd(null)).toBeNull();
  });
});

describe("délai d'équipe : messages", () => {
  const end = new Date(Date.UTC(2026, 11, 7, 20, 0));

  it("donne la date de fin à la personne concernée et à une autre personne", () => {
    expect(teamCooldownMessage("self", end)).toContain("jusqu’au lun. 7 déc. à 21:00");
    expect(teamCooldownMessage("other", end)).toContain("Cette personne ne peut pas rejoindre de famille jusqu’au lun. 7 déc. à 21:00");
  });

  it("garde un texte clair sans date connue", () => {
    expect(teamCooldownMessage("self", null)).toContain("7 jours");
    expect(teamCooldownMessage("self", undefined)).not.toContain("jusqu’au");
  });

  it("applique la date aux codes de résultat du site, et seulement à eux", () => {
    expect(cooldownResultMessage("cooldown", "base", end)).toContain("jusqu’au lun. 7 déc. à 21:00");
    expect(cooldownResultMessage("answer_cooldown", "base", end)).toContain("jusqu’au lun. 7 déc. à 21:00");
    expect(cooldownResultMessage("invite_cooldown", "base", end)).toContain("Cette personne");
    expect(cooldownResultMessage("left", "Tu as quitté l’équipe.", end)).toContain("à partir du lun. 7 déc. à 21:00");
    expect(cooldownResultMessage("left", "Tu as quitté l’équipe.", null)).toBe("Tu as quitté l’équipe.");
    expect(cooldownResultMessage("full", "Complète.", end)).toBe("Complète.");
  });

  it("n'affiche une date d'URL que si elle est plausible (jamais une date arbitraire)", () => {
    const now = Date.UTC(2026, 11, 1);
    expect(parseCooldownParam(String(now + 3 * 86_400_000), now)?.getTime()).toBe(now + 3 * 86_400_000);
    expect(parseCooldownParam(String(now + 30 * 86_400_000), now)).toBeNull();
    expect(parseCooldownParam(String(now - 86_400_000), now)).toBeNull();
    expect(parseCooldownParam("abc", now)).toBeNull();
    expect(parseCooldownParam(undefined, now)).toBeNull();
  });
});
