import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/community-isolation", () => ({ communityMemberUserWhere: vi.fn() }));

import { describeMissingPlayers, resolveProposalAvailability } from "./proposal-availability";

const user = (id: string) => ({ id, discordName: id }) as never;
const owner = (id: string, weekly: { dayOfWeek: number; startTime: string; endTime: string }[] = [], overrides: never[] = []) =>
  ({ ...(user(id) as object), weeklyAvailability: weekly, availabilityOverrides: overrides }) as never;
const game = { minPlayers: 2, maxPlayers: 4 };
const date = new Date("2026-11-30T20:00:00.000Z"); // lundi

describe("resolveProposalAvailability (soirée privée à 2, 30/11)", () => {
  it("2 votants qui possèdent le jeu, sans aucun créneau saisi : jouable", () => {
    const r = resolveProposalAvailability(game, date, [owner("melah"), owner("zey")], [user("melah"), user("zey")]);
    expect(r.jouable).toBe(true);
    expect(r.missing).toEqual([]);
  });

  it("sans vote ni créneau : personne n'est compté (comportement historique)", () => {
    const r = resolveProposalAvailability(game, date, [owner("melah"), owner("zey")], []);
    expect(r.jouable).toBe(false);
  });

  it("un votant qui ne possède pas le jeu compte comme joueur (Rob Run, 04/12)", () => {
    const r = resolveProposalAvailability(game, date, [owner("zey")], [user("melah"), user("zey")]);
    expect(r.jouable).toBe(true);
    expect(r.availableOwners.map((u) => u.id).sort()).toEqual(["melah", "zey"]);
    expect(describeMissingPlayers(r.missing)).toBeNull();
  });

  it("3 votants sans aucun propriétaire : jouable pour un jeu de 3 joueurs", () => {
    const r = resolveProposalAvailability({ minPlayers: 3, maxPlayers: 4 }, date, [], [user("a"), user("b"), user("c")]);
    expect(r.jouable).toBe(true);
    expect(r.missing).toEqual([]);
  });

  it("2 votants sans le jeu pour un minimum de 3 : pas jouable", () => {
    const r = resolveProposalAvailability({ minPlayers: 3, maxPlayers: 4 }, date, [], [user("a"), user("b")]);
    expect(r.jouable).toBe(false);
  });

  it("un propriétaire qui n'a pas voté reste compté s'il est dispo, sans doublon avec un votant propriétaire", () => {
    const slot = { dayOfWeek: date.getUTCDay(), startTime: "19:00", endTime: "21:00" };
    const r = resolveProposalAvailability(game, date, [owner("a", [slot]), owner("b")], [user("b"), user("b"), user("c")]);
    expect(r.availableOwners.map((u) => u.id).sort()).toEqual(["a", "b", "c"]);
  });

  it("un votant sans le jeu explicitement indisponible ce jour-là n'est pas compté", () => {
    const off = { date, available: false, startTime: null, endTime: null };
    const c = { ...(user("c") as object), availabilityOverrides: [off] } as never;
    const r = resolveProposalAvailability(game, date, [owner("a")], [user("a"), c]);
    expect(r.jouable).toBe(false);
    expect(describeMissingPlayers(r.missing)).toBe("c n'est pas dispo sur le créneau");
  });

  it("un votant indisponible explicitement ce jour-là manque", () => {
    const off = { date, available: false, startTime: null, endTime: null } as never;
    const r = resolveProposalAvailability(game, date, [owner("melah", [], [off] as never), owner("zey")], [user("melah"), user("zey")]);
    expect(r.jouable).toBe(false);
    expect(describeMissingPlayers(r.missing)).toBe("melah n'est pas dispo sur le créneau");
  });
});
