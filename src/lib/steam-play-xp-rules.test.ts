import { describe, expect, it } from "vitest";
import { xpWindowCap } from "./xp";
import {
  STEAM_PLAY_CONTINUITY_CAP_MIN, STEAM_PLAY_MAX_CREDIT_MIN, STEAM_PLAY_MAX_GAP_MIN, XP_STEAM_MAX_DAILY_XP,
  STEAM_PARTY_MAX_PER_DAY, STEAM_PARTY_WINDOW_MIN, XP_STEAM_HOUR_XP, XP_STEAM_PARTY_BONUS, detectParties, partySourceId, partySourcePrefix,
  computeSampleCredit, hourXp, isSteamPlayXpEnabled, payableHours, payableMinutes, steamPlayDayKey,
} from "./steam-play-xp-rules";

const MIN = 60_000;
/** Base relative : midi UTC d'aujourd'hui (aucune date fixe). */
const base = () => { const d = new Date(); d.setUTCHours(12, 0, 0, 0); return d; };
const at = (minutes: number) => new Date(base().getTime() + minutes * MIN);

describe("barème horaire", () => {
  it("20 XP aux heures 1 à 3, 10 XP aux heures 4 à 6, 0 au-delà ; 90 XP par jour", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 0, -1, 1.5].map(hourXp)).toEqual([20, 20, 20, 10, 10, 10, 0, 0, 0, 0]);
    expect(XP_STEAM_MAX_DAILY_XP).toBe(90);
  });
  it("heures payables autour de 3 h, 6 h et 7 h (jamais plus de 6)", () => {
    expect([179, 180, 359, 360, 420, 1000].map(payableHours)).toEqual([2, 3, 5, 6, 6, 6]);
    expect(payableHours(-5)).toBe(0);
  });
  it("le temps payable est borné par Steam ; rien de connu = rien de payé", () => {
    expect(payableMinutes(120, 45)).toBe(45);
    expect(payableMinutes(120, 500)).toBe(120);
    expect(payableMinutes(120, null)).toBe(0);
    expect(payableMinutes(120, 0)).toBe(0);
  });
  it("interrupteur : exactement `true`", () => {
    expect(isSteamPlayXpEnabled({ STEAM_PLAY_XP_ENABLED: "true" })).toBe(true);
    for (const v of [undefined, "", "1", "TRUE", "false"]) expect(isSteamPlayXpEnabled({ STEAM_PLAY_XP_ENABLED: v })).toBe(false);
  });
});

describe("crédit d'un échantillon", () => {
  const sample = (gapMin: number, over: Partial<Parameters<typeof computeSampleCredit>[0]> = {}) =>
    computeSampleCredit({ now: at(gapMin), lastSampleAt: at(0), sameGame: true, streakStartedAt: at(0), ...over });

  it("écarts de 15 min : 4 échantillons font une heure", () => {
    let last = at(0); let started = at(0); let total = 0;
    for (let i = 1; i <= 4; i += 1) {
      const r = computeSampleCredit({ now: at(i * 15), lastSampleAt: last, sameGame: true, streakStartedAt: started });
      total += r.creditMinutes; last = at(i * 15); started = r.streakStartedAt;
    }
    expect(total).toBe(60);
  });
  it("cron manqué (écart de 30 min) : crédit plafonné à 20 min, session continue", () => {
    const r = sample(30);
    expect(r.creditMinutes).toBe(STEAM_PLAY_MAX_CREDIT_MIN);
    expect(r.streakStartedAt).toEqual(at(0));
  });
  it("pause nocturne (écart de 6 h) : crédit 0 et la continuité repart à zéro", () => {
    const r = sample(6 * 60);
    expect(r.creditMinutes).toBe(0);
    expect(r.streakStartedAt).toEqual(at(6 * 60));
  });
  it("la limite de 35 min est incluse, 36 min repart à zéro", () => {
    expect(sample(STEAM_PLAY_MAX_GAP_MIN).creditMinutes).toBe(STEAM_PLAY_MAX_CREDIT_MIN);
    expect(sample(STEAM_PLAY_MAX_GAP_MIN + 1).creditMinutes).toBe(0);
  });
  it("changement de jeu ou premier échantillon : 0 et nouvelle session", () => {
    expect(sample(15, { sameGame: false })).toEqual({ creditMinutes: 0, streakStartedAt: at(15) });
    expect(sample(15, { lastSampleAt: null })).toEqual({ creditMinutes: 0, streakStartedAt: at(15) });
  });
  it("plafond de continuité de 4 h sur le même jeu", () => {
    const r = computeSampleCredit({ now: at(STEAM_PLAY_CONTINUITY_CAP_MIN + 15), lastSampleAt: at(STEAM_PLAY_CONTINUITY_CAP_MIN), sameGame: true, streakStartedAt: at(0) });
    expect(r.creditMinutes).toBe(0);
    const partial = computeSampleCredit({ now: at(STEAM_PLAY_CONTINUITY_CAP_MIN - 5), lastSampleAt: at(STEAM_PLAY_CONTINUITY_CAP_MIN - 15), sameGame: true, streakStartedAt: at(0) });
    expect(partial.creditMinutes).toBe(10);
  });
  it("horloge reculée : aucun crédit", () => {
    expect(sample(-5).creditMinutes).toBe(0);
  });
});

describe("jour civil Europe/Paris", () => {
  /** Instant UTC dont l'heure de Paris est `hour:minute`, le jour Paris d'aujourd'hui (calculé, pas de date fixe). */
  function parisInstant(hour: number, minute: number, dayOffset: number): Date {
    const probe = new Date(); probe.setUTCHours(12, 0, 0, 0); probe.setUTCDate(probe.getUTCDate() + dayOffset);
    for (let shift = 0; shift < 24; shift += 1) {
      const d = new Date(probe.getTime() + shift * 3_600_000); d.setUTCMinutes(minute);
      const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hour12: false }).format(d));
      if (h === hour % 24) return d;
    }
    throw new Error("introuvable");
  }
  it("le passage de minuit Paris change de jour, et tout autre instant garde le même jour", () => {
    const before = parisInstant(23, 50, 0);
    const after = new Date(before.getTime() + 20 * MIN);
    expect(steamPlayDayKey(before)).not.toBe(steamPlayDayKey(after));
    expect(steamPlayDayKey(new Date(before.getTime() - 60 * MIN))).toBe(steamPlayDayKey(before));
  });
  it("chaque jour civil a une clé distincte, même un jour de 23 h ou de 25 h (calcul relatif)", () => {
    const keys = new Set<string>();
    for (let offset = -400; offset <= 400; offset += 1) keys.add(steamPlayDayKey(parisInstant(12, 0, offset)));
    expect(keys.size).toBe(801);
    // 00:30 Paris du lendemain est toujours un jour de plus que 23:30 Paris, quelle que soit la durée du jour (23 h, 24 h ou 25 h).
    for (let offset = -400; offset <= 400; offset += 37) {
      expect(steamPlayDayKey(parisInstant(0, 30, offset + 1))).not.toBe(steamPlayDayKey(parisInstant(23, 30, offset)));
    }
  });
});

describe("R02 — partie détectée (règles pures)", () => {
  const now = new Date();
  const ago = (min: number) => new Date(now.getTime() - min * 60_000);
  const s = (userId: string, appid: number | null, min = 0) => ({ userId, appid, observedAt: ago(min) });

  it("2 joueurs sur le même jeu = une partie, 1 seul = aucune, jeux différents = aucune", () => {
    expect(detectParties([s("a", 10), s("b", 10)], now)).toEqual([{ appid: 10, userIds: ["a", "b"] }]);
    expect(detectParties([s("a", 10)], now)).toEqual([]);
    expect(detectParties([s("a", 10), s("b", 20)], now)).toEqual([]);
  });
  it("le même joueur deux fois ne fait pas une partie ; appid nul ou invalide ignoré", () => {
    expect(detectParties([s("a", 10), s("a", 10)], now)).toEqual([]);
    expect(detectParties([s("a", null), s("b", null), s("c", 0), s("d", 0)], now)).toEqual([]);
  });
  it("fenêtre : observation plus vieille que STEAM_PARTY_WINDOW_MIN ou dans le futur exclue", () => {
    expect(detectParties([s("a", 10), s("b", 10, STEAM_PARTY_WINDOW_MIN)], now)).toHaveLength(1);
    expect(detectParties([s("a", 10), s("b", 10, STEAM_PARTY_WINDOW_MIN + 1)], now)).toEqual([]);
    expect(detectParties([s("a", 10), s("b", 10, -1)], now)).toEqual([]);
  });
  it("plusieurs parties, ordre déterministe ; constantes et filet de awardXp cohérents", () => {
    const parties = detectParties([s("c", 20), s("a", 10), s("d", 20), s("b", 10), s("e", 20)], now);
    expect(parties).toEqual([{ appid: 10, userIds: ["a", "b"] }, { appid: 20, userIds: ["c", "d", "e"] }]);
    expect(xpWindowCap("STEAM_PLAY")?.max).toBe(XP_STEAM_HOUR_XP.length + STEAM_PARTY_MAX_PER_DAY);
    expect(partySourceId("2026-12-20", 7)).toBe("party:2026-12-20:7");
    expect(partySourceId("2026-12-20", 7).startsWith(partySourcePrefix("2026-12-20"))).toBe(true);
    expect(XP_STEAM_PARTY_BONUS).toBeGreaterThan(0);
  });
});
