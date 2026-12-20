import { describe, it, expect } from "vitest";
import {
  xpForLevel,
  levelForXp,
  titleForLevel,
  rankForLevel,
  LEVEL_TITLES,
  streakMultiplier,
  computeAwardedAmount,
  didLevelUp,
  levelProgress,
  rankProgress,
} from "@/lib/xp";

describe("xpForLevel / levelForXp (courbe 50 × (niveau-1)²)", () => {
  it("respecte les repères documentés dans xp.ts", () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(50);
    expect(xpForLevel(5)).toBe(800);
    expect(xpForLevel(10)).toBe(4050);
    expect(xpForLevel(20)).toBe(18050);
  });

  it("levelForXp est l'inverse de xpForLevel aux paliers exacts", () => {
    for (const level of [1, 2, 5, 10, 20, 50]) {
      expect(levelForXp(xpForLevel(level))).toBe(level);
    }
  });

  it("levelForXp ne fait pas passer au niveau suivant juste avant le seuil", () => {
    expect(levelForXp(xpForLevel(5) - 1)).toBe(4);
  });

  it("levelForXp gère un XP négatif ou nul sans lever d'erreur (niveau 1)", () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(-100)).toBe(1);
  });
});

describe("titleForLevel", () => {
  it("renvoie le titre du palier courant, pas le suivant", () => {
    expect(titleForLevel(1)).toBe("Recrue");
    expect(titleForLevel(4)).toBe("Recrue");
    expect(titleForLevel(5)).toBe("Apprenti");
    expect(titleForLevel(9)).toBe("Apprenti");
    expect(titleForLevel(10)).toBe("Habitué");
    expect(titleForLevel(100)).toBe("Immortel");
  });

  it("plafonne au dernier titre au-delà du niveau 100", () => {
    expect(titleForLevel(250)).toBe("Immortel");
  });

  it("progression logique : paliers strictement croissants, du niveau 1 au sommet, sans titre moqueur pour un débutant", () => {
    const levels = LEVEL_TITLES.map((tier) => tier.level);
    expect(levels[0]).toBe(1);
    expect([...levels].sort((x, y) => x - y)).toEqual(levels);
    expect(new Set(levels).size).toBe(levels.length);
    expect(new Set(LEVEL_TITLES.map((tier) => tier.title)).size).toBe(LEVEL_TITLES.length);
    const beginners = LEVEL_TITLES.filter((tier) => tier.level < 20).map((tier) => tier.title);
    for (const banned of ["Noob", "Victime", "PAPED", "Sans-vie"]) expect(beginners).not.toContain(banned);
    expect(LEVEL_TITLES.at(-1)?.level).toBe(100);
  });
});

describe("rankForLevel", () => {
  it("respecte les paliers de rang", () => {
    expect(rankForLevel(1).name).toBe("Bronze");
    expect(rankForLevel(3).name).toBe("Bronze");
    expect(rankForLevel(4).name).toBe("Argent");
    expect(rankForLevel(9).name).toBe("Argent");
    expect(rankForLevel(10).name).toBe("Or");
    expect(rankForLevel(19).name).toBe("Or");
    expect(rankForLevel(20).name).toBe("Platine");
    expect(rankForLevel(34).name).toBe("Platine");
    expect(rankForLevel(35).name).toBe("Diamant");
    expect(rankForLevel(59).name).toBe("Diamant");
    expect(rankForLevel(60).name).toBe("Légende");
    expect(rankForLevel(100).name).toBe("Légende");
  });

  it("seul le rang Légende a le halo pulsant", () => {
    expect(rankForLevel(59).glowing).toBeUndefined();
    expect(rankForLevel(60).glowing).toBe(true);
  });
});

describe("changement de seuils des grades : silencieux, annonce normale ensuite", () => {
  it("aucune annonce rétroactive : sans gain d'XP, didLevelUp ne se déclenche pas même si le grade calculé a changé", () => {
    const xp = xpForLevel(5);
    expect(didLevelUp(xp, xp)).toBe(false);
  });
  it("un gain qui franchit un seuil de grade déclenche l'annonce, y compris à 4, 10, 20, 35 et 60", () => {
    for (const level of [4, 10, 20, 35, 60]) {
      const before = xpForLevel(level) - 1;
      const after = xpForLevel(level);
      expect(didLevelUp(before, after)).toBe(true);
      expect(rankForLevel(levelForXp(after)).name).not.toBe(rankForLevel(levelForXp(before)).name);
    }
  });
});

describe("streakMultiplier", () => {
  it("aucun bonus pour un streak de 0 ou 1", () => {
    expect(streakMultiplier(0)).toBe(1);
    expect(streakMultiplier(1)).toBe(1);
  });

  it("+5 % par jour de streak au-delà du premier", () => {
    expect(streakMultiplier(2)).toBeCloseTo(1.05);
    expect(streakMultiplier(3)).toBeCloseTo(1.1);
  });

  it("plafonne à +50 % à partir du jour 11", () => {
    expect(streakMultiplier(11)).toBeCloseTo(1.5);
    expect(streakMultiplier(50)).toBeCloseTo(1.5);
  });
});

describe("computeAwardedAmount (extrait de awardXp, PR atomicité XP)", () => {
  it("sans streak (streak <= 1) : montant de base inchangé", () => {
    expect(computeAwardedAmount(30, 0, true)).toBe(30);
    expect(computeAwardedAmount(30, 1, true)).toBe(30);
  });

  it("applique le multiplicateur de streak quand applyStreak est vrai", () => {
    // streak 3 → ×1.10 (cf. streakMultiplier), 30 × 1.10 = 33
    expect(computeAwardedAmount(30, 3, true)).toBe(33);
  });

  it("ignore le streak quand applyStreak est faux (backfill)", () => {
    expect(computeAwardedAmount(30, 11, false)).toBe(30);
  });

  it("arrondit le montant final", () => {
    // streak 2 → ×1.05, 15 × 1.05 = 15.75 → 16
    expect(computeAwardedAmount(15, 2, true)).toBe(16);
  });
});

describe("didLevelUp (extrait de awardXp, PR atomicité XP)", () => {
  it("détecte un franchissement de palier", () => {
    // xpForLevel(2) = 50 : avant 45 (niveau 1), après 55 (niveau 2)
    expect(didLevelUp(45, 55)).toBe(true);
  });

  it("aucun franchissement si le niveau reste le même", () => {
    expect(didLevelUp(10, 45)).toBe(false);
  });

  it("pas de faux positif pile au seuil (avant == seuil, après > seuil)", () => {
    expect(didLevelUp(xpForLevel(2), xpForLevel(2) + 1)).toBe(false);
  });

  it("détecte le franchissement pile sur le seuil suivant", () => {
    expect(didLevelUp(xpForLevel(2) - 1, xpForLevel(2))).toBe(true);
  });
});

describe("vocabulaire unique de la progression XP (audit du 23/11/2026)", () => {
  it("progression vers le niveau suivant : 771 XP = niveau 4, 321 / 350, 92 %", () => {
    const p = levelProgress(771);
    expect(p).toMatchObject({ level: 4, earned: 321, needed: 350, remaining: 29 });
    expect(Math.floor(p.fraction * 100)).toBe(91);
    expect(levelProgress(0)).toMatchObject({ level: 1, earned: 0, needed: 50, remaining: 50, fraction: 0 });
    expect(levelProgress(-5).level).toBe(1);
  });
  it("progression vers le rang suivant : 771 XP (niveau 4) = déjà Argent, 3 279 XP avant Or (niveau 10)", () => {
    const r = rankProgress(771);
    expect(r.current.name).toBe("Argent");
    expect(r.next?.name).toBe("Or");
    expect(r.remaining).toBe(3279);
    expect(Math.floor(r.fraction * 100)).toBe(8);
  });
  it("progression vers Argent depuis Bronze : 100 XP (niveau 3), 350 XP restants avant le niveau 4", () => {
    const r = rankProgress(100);
    expect(r.current.name).toBe("Bronze");
    expect(r.next?.name).toBe("Argent");
    expect(r.remaining).toBe(xpForLevel(4) - 100);
  });
  it("rang maximal : pas de rang suivant", () => {
    const r = rankProgress(xpForLevel(120));
    expect(r.current.name).toBe("Légende");
    expect(r.next).toBeNull();
    expect(r.remaining).toBeNull();
  });
});

describe("bonus « soirée validée » (R04)", () => {
  it("60 XP par joueur confirmé, +30 pour l'organisateur, rien sous 2 joueurs", async () => {
    const { sessionValidatedBonusAmount, XP_SESSION_VALIDATED_BONUS, XP_AMOUNTS } = await import("./xp");
    expect(sessionValidatedBonusAmount(false, 2)).toBe(60);
    expect(sessionValidatedBonusAmount(true, 2)).toBe(90);
    expect(sessionValidatedBonusAmount(true, 1)).toBeNull();
    expect(sessionValidatedBonusAmount(false, 0)).toBeNull();
    expect(XP_SESSION_VALIDATED_BONUS).toBeGreaterThanOrEqual(2 * XP_AMOUNTS.PARTICIPATE);
  });
  it("plafond glissant de 3 sur 24 h pour ce motif", async () => {
    const { xpWindowCap, CREATE_SESSION_XP_WINDOW_MS } = await import("./xp");
    expect(xpWindowCap("SESSION_VALIDATED_BONUS")).toEqual({ max: 3, windowMs: CREATE_SESSION_XP_WINDOW_MS });
  });
});
