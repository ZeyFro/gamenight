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

  it("un votant qui ne possède pas le jeu manque, avec la raison", () => {
    const r = resolveProposalAvailability(game, date, [owner("zey")], [user("melah"), user("zey")]);
    expect(r.jouable).toBe(false);
    expect(describeMissingPlayers(r.missing)).toBe("melah ne possède pas le jeu");
  });

  it("un votant indisponible explicitement ce jour-là manque", () => {
    const off = { date, available: false, startTime: null, endTime: null } as never;
    const r = resolveProposalAvailability(game, date, [owner("melah", [], [off] as never), owner("zey")], [user("melah"), user("zey")]);
    expect(r.jouable).toBe(false);
    expect(describeMissingPlayers(r.missing)).toBe("melah n'est pas dispo sur le créneau");
  });
});
