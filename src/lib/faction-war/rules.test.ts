import { describe, expect, it } from "vitest";
import {
  countContributions, FACTION_DAILY_CAP, factionDaysLeft, factionRewards, factionScore, factionTier, factionWarPeriod, livingFactions, rankFactions, ropePosition, winningFactions,
  type FactionEvent, type FactionSource, type FactionStint,
} from "./rules";
import { getTowerSchoolSeason } from "@/lib/tower-challenge-seasons";

const at = (iso: string) => new Date(iso);
const START = at("2026-12-24T00:00:00Z");
const END = at("2027-01-31T23:00:00Z");
const event = (userId: string, iso: string, source: FactionSource = "validatedSession", units = 1): FactionEvent => ({ userId, source, units, at: at(iso) });
const stint = (userId: string, teamId: string, joinedAt = START, leftAt: Date | null = null): FactionStint => ({ userId, teamId, joinedAt, leftAt });
const team = (teamId: string) => ({ teamId, name: teamId, color: null, emblem: null });
/** Contributions directes : famille, puis points de chaque membre. */
const camps = (input: Record<string, number[]>) => {
  const byTeam = new Map(Object.entries(input).map(([id, points]) => [id, new Map(points.map((value, i) => [`${id}${i}`, value]))]));
  return { byTeam, byMember: new Map([...byTeam.values()].flatMap((members) => [...members])), onDay: () => 0 };
};
const rank = (input: Record<string, number[]>) => rankFactions(Object.keys(input).map(team), camps(input));

describe("durée", () => {
  it("un mois civil de Paris, été comme hiver", () => {
    expect(factionWarPeriod(at("2026-12-31T23:30:00Z"))).toEqual({ name: "Guerre de janvier 2027", startAt: at("2026-12-31T23:00:00Z"), endAt: at("2027-01-31T23:00:00Z") });
    expect(factionWarPeriod(at("2027-03-31T21:59:59Z"))).toMatchObject({ name: "Guerre de mars 2027", startAt: at("2027-02-28T23:00:00Z"), endAt: at("2027-03-31T22:00:00Z") });
    expect(factionWarPeriod(at("2027-10-31T12:00:00Z"))).toMatchObject({ name: "Guerre d’octobre 2027", startAt: at("2027-09-30T22:00:00Z"), endAt: at("2027-10-31T23:00:00Z") });
  });

  it("les guerres se suivent sans trou et chaque saison de la Tour en contient un nombre entier", () => {
    const starts = new Set<number>();
    for (let now = at("2026-12-15T12:00:00Z"), i = 0; i < 24; i++) {
      const war = factionWarPeriod(now);
      starts.add(war.startAt.getTime());
      expect(factionWarPeriod(war.endAt).startAt).toEqual(war.endAt);
      now = war.endAt;
    }
    for (let now = at("2026-12-15T12:00:00Z"), i = 0; i < 6; i++) {
      const season = getTowerSchoolSeason(now);
      expect(starts.has(season.startAt.getTime()), season.name).toBe(true);
      now = season.endAt;
    }
  });
});

describe("contributions", () => {
  it("plafond du jour, remis à zéro à minuit de Paris et non à minuit UTC", () => {
    const events = [event("a", "2027-01-05T20:00:00Z", "floor", 12), event("a", "2027-01-05T22:30:00Z"), event("a", "2027-01-05T23:30:00Z")];
    const result = countContributions(events, [stint("a", "x")]);
    expect(result.onDay("a", "2027-01-05")).toBe(FACTION_DAILY_CAP);
    expect(result.onDay("a", "2027-01-06")).toBe(25);
    expect(result.byMember.get("a")).toBe(FACTION_DAILY_CAP + 25);
  });

  it("changement de famille : chaque action reste au camp du moment, sans double compte ni second plafond", () => {
    const moved = at("2027-01-05T12:00:00Z");
    const events = [event("a", "2027-01-05T10:00:00Z", "floor", 3), event("a", "2027-01-05T14:00:00Z", "floor", 4), event("a", "2027-01-06T14:00:00Z")];
    const result = countContributions(events, [stint("a", "x", START, moved), stint("a", "y", moved)]);
    expect(result.byTeam.get("x")?.get("a")).toBe(30);
    expect(result.byTeam.get("y")?.get("a")).toBe(20 + 25);
    expect(result.byMember.get("a")).toBe(75);
  });

  it("famille en vie : un membre présent à la fin suffit, un départ antérieur non", () => {
    const end = END;
    expect([...livingFactions([stint("a", "x", START, new Date(end.getTime() + 1)), stint("b", "y", START, new Date(end.getTime() - 1)), stint("c", "z"), stint("d", "w", end)], end)]).toEqual(["x", "z"]);
  });

  it("sans famille, avant d'y entrer ou entre deux familles : rien", () => {
    const result = countContributions([event("a", "2027-01-05T10:00:00Z"), event("b", "2027-01-05T10:00:00Z")], [stint("a", "x", at("2027-01-06T00:00:00Z"))]);
    expect(result.byMember.size).toBe(0);
  });
});

describe("classement", () => {
  it("moyenne des membres qui comptent : sous 50 points, un membre ne pèse ni en bien ni en mal", () => {
    const [first] = rank({ x: [300, 200, 49, 10], y: [240, 240] });
    expect(first).toMatchObject({ teamId: "x", points: 500, members: 2, rank: 1 });
    expect(factionScore(first)).toBe(250);
  });

  it("seul dans sa famille : jamais classé, même avec le maximum", () => {
    const standings = rank({ solo: [1_500], duo: [60, 60] });
    expect(standings.map(({ teamId, rank: position }) => [teamId, position])).toEqual([["duo", 1], ["solo", null]]);
    expect(winningFactions(standings)).toEqual([]);
  });

  it("égalité exacte : même place et victoire partagée ; un écart infime ne l'est pas", () => {
    const tied = rank({ a: [100, 100, 101], b: [100, 100, 101, 100, 100, 101], c: [100, 100] });
    expect(tied.map(({ rank: position }) => position)).toEqual([1, 1, 3]);
    expect(winningFactions(tied)).toEqual(["a", "b"]);
  });

  it("aucune famille, ou famille disparue : pas de vainqueur, pas d'erreur", () => {
    expect(winningFactions(rank({}))).toEqual([]);
    expect(rankFactions([team("y")], camps({ x: [500, 500], y: [60, 60] })).map(({ teamId }) => teamId)).toEqual(["y"]);
  });
});

it("distinctions : palier pour tous, victoire à qui compte dans le camp gagnant, rien sous 50 points", () => {
  const contributions = camps({ x: [900, 200, 40], y: [500, 60] });
  expect(factionRewards(contributions, ["x"])).toEqual([
    { userId: "x0", points: 900, tier: 4, won: true }, { userId: "x1", points: 200, tier: 2, won: true },
    { userId: "y0", points: 500, tier: 3, won: false }, { userId: "y1", points: 60, tier: 1, won: false },
  ]);
  expect([0, 49, 50, 199, 900].map(factionTier)).toEqual([0, 0, 1, 1, 4]);
});

it("corde : au centre à égalité, du côté du meilleur sinon, jamais hors du cadre", () => {
  expect([ropePosition(0, 0), ropePosition(5, 5), ropePosition(900, 1), ropePosition(1, 900)]).toEqual([50, 50, 8, 92]);
  expect(ropePosition(110, 100)).toBeLessThan(50);
});

/** Simulation de docs/FACTIONS.md : mois de 30 jours, vraies règles, hasard à graine fixe. */
describe("une famille de 10 ne bat pas d'office une famille de 3", () => {
  const DAY = 86_400_000;
  /** `FACTION_SIMULATION=1` : 1 000 tirages et résultats affichés (chiffres de la doc). */
  const runs = process.env.FACTION_SIMULATION ? 1_000 : 150;
  let seed = 0;
  const random = () => { seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0; return seed / 2 ** 32; };
  /** Chances par jour : jouer ce jour-là, puis finir une mission, une soirée, un étage. */
  const PROFILES = { casual: [0.3, 0.6, 0.15, 0.3], regular: [0.6, 0.8, 0.25, 0.6] } as const;
  type Profile = keyof typeof PROFILES;
  const family = (id: string, size: number, profile: Profile, active: number) => {
    const events: FactionEvent[] = [];
    const [play, mission, evening, floor] = PROFILES[profile];
    for (let m = 0; m < size; m++) {
      if (random() >= active) continue;
      for (let d = 0; d < 30; d++) {
        if (random() >= play) continue;
        const add = (source: FactionSource, units = 1) => events.push({ userId: `${id}${m}`, source, units, at: new Date(START.getTime() + d * DAY + 12 * 3_600_000) });
        for (let i = 0; i < 3; i++) if (random() < mission) add("dailyMission");
        if (random() < evening) add("validatedSession");
        if (random() < floor) add("floor");
      }
    }
    return { events, stints: Array.from({ length: size }, (_, m) => stint(`${id}${m}`, id)) };
  };
  const duel = (big: Profile, small: Profile, active: number) => {
    const won = { big: 0, small: 0, none: 0, bigByTotal: 0 };
    seed = 2_027;
    for (let i = 0; i < runs; i++) {
      const [ten, three] = [family("ten", 10, big, active), family("three", 3, small, active)];
      const contributions = countContributions([...ten.events, ...three.events], [...ten.stints, ...three.stints]);
      const winners = winningFactions(rankFactions([team("ten"), team("three")], contributions));
      if (winners.length === 0) won.none += 1;
      else if (winners.includes("ten")) won.big += 1;
      else won.small += 1;
      const total = (id: string) => [...(contributions.byTeam.get(id)?.values() ?? [])].reduce((sum, value) => sum + value, 0);
      if (total("ten") > total("three")) won.bigByTotal += 1;
    }
    return Object.fromEntries(Object.entries(won).map(([key, count]) => [key, Math.round((100 * count) / runs)]));
  };

  it("même assiduité : autour d'une chance sur deux, alors qu'un simple total donnerait toujours la grande", () => {
    const result = duel("regular", "regular", 1);
    if (process.env.FACTION_SIMULATION) console.log("pareil", result, "| 70 % actifs", duel("regular", "regular", 0.7), "| 10 occasionnels", duel("casual", "regular", 1));
    expect(result.big).toBeGreaterThan(40);
    expect(result.big).toBeLessThan(60);
    expect(result.bigByTotal).toBe(100);
  }, 60_000);

  it("dix occasionnels perdent contre trois réguliers", () => {
    const result = duel("casual", "regular", 1);
    expect(result.small).toBeGreaterThan(95);
    expect(result.bigByTotal).toBeGreaterThan(50);
  }, 60_000);
});

describe("compteur de jours", () => {
  it("#1081 : 31 jours le 1er octobre juste après minuit (le mois du passage à l'heure d'hiver), 1 le dernier soir", () => {
    const { endAt } = factionWarPeriod(at("2026-10-15T12:00:00Z"));
    expect(factionDaysLeft(endAt, at("2026-09-30T22:30:00Z"))).toBe(31); // 1er octobre, 0 h 30 à Paris
    expect(factionDaysLeft(endAt, at("2026-10-31T22:30:00Z"))).toBe(1); // 31 octobre, 23 h 30 à Paris
  });
});
