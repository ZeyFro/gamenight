import { describe, expect, it } from "vitest";
import {
  announcementMessage, isTowerSeasonAnnounceEnabled, parsePodiumButtonId, podiumButtonId, proposalMessage, shouldKeepChampionRole,
  towerChampionRoleId, towerHallOfFameChannelId, towerSeasonApproverDiscordId,
} from "./tower-season-announce-rules";

const ON = { TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED: "true", TOWER_SEASON_AWARDS_ENABLED: "true", TOWER_CHALLENGES_ENABLED: "true" };
const key = { communityId: "cmuyc0dbr0000jw06snv2eqhg", seasonStartAt: new Date("2026-11-30T23:00:00Z") };

describe("annonce du podium : règles pures", () => {
  it.each([undefined, "", "false", "TRUE", "1"])("interrupteur %o : éteint", value => {
    expect(isTowerSeasonAnnounceEnabled({ ...ON, TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED: value })).toBe(false);
  });
  it("exige aussi les distinctions et la Tour allumées", () => {
    expect(isTowerSeasonAnnounceEnabled(ON)).toBe(true);
    expect(isTowerSeasonAnnounceEnabled({ ...ON, TOWER_SEASON_AWARDS_ENABLED: "false" })).toBe(false);
    expect(isTowerSeasonAnnounceEnabled({ ...ON, TOWER_CHALLENGES_ENABLED: undefined })).toBe(false);
  });

  it("n'accepte que des identifiants Discord numériques", () => {
    expect(towerSeasonApproverDiscordId({ TOWER_SEASON_AWARDS_APPROVER_DISCORD_ID: " 123456789012345678 " })).toBe("123456789012345678");
    expect(towerSeasonApproverDiscordId({ TOWER_SEASON_AWARDS_APPROVER_DISCORD_ID: "maxime" })).toBeNull();
    expect(towerHallOfFameChannelId({ TOWER_DISCORD_HALL_OF_FAME_CHANNEL_ID: "" })).toBeNull();
    expect(towerChampionRoleId({ TOWER_SEASON_CHAMPION_ROLE_ID: "1574736743759089756" })).toBe("1574736743759089756");
    expect(towerChampionRoleId({})).toBeNull();
  });

  it("boutons : aller-retour exact, refus de toute autre forme", () => {
    const id = podiumButtonId("approve", key);
    expect(id.length).toBeLessThanOrEqual(100);
    expect(parsePodiumButtonId(id)).toEqual({ decision: "approve", ...key });
    expect(parsePodiumButtonId(podiumButtonId("refuse", key))?.decision).toBe("refuse");
    for (const bad of ["gn:hof:publish:c:1764543600000", "gn:hof:approve:c", "gn:hof:approve:c d:1764543600000", "gn:tower:vote:x:yes"]) {
      expect(parsePodiumButtonId(bad)).toBeNull();
    }
  });

  const winners = [
    { place: 1, displayName: "alpha", discordId: "111111111111111111", floors: 6 },
    { place: 1, displayName: "bravo", discordId: "222222222222222222", floors: 6 },
    { place: 3, displayName: "Ancien membre", discordId: "deleted:abc", floors: null },
  ];

  it("MP de proposition : aucune mention, deux boutons", () => {
    const message = proposalMessage("S1 · 2026-2027", winners, key);
    expect(message.content).toContain("Publier l'annonce du podium de S1 · 2026-2027 dans ⭐・hall-of-fame ?");
    expect(message.content).not.toContain("<@");
    expect(message.allowedMentions).toEqual({ parse: [] });
    expect(message.components[0].components.map(button => button.label)).toEqual(["Approuver", "Refuser"]);
  });

  it("annonce : mentionne seulement les lauréats identifiables, jamais @everyone ni un rôle", () => {
    const message = announcementMessage("S1 · 2026-2027", winners);
    expect(message.content).toContain("<@111111111111111111>");
    expect(message.content).toContain("<@222222222222222222>");
    expect(message.content).toContain("Ancien membre");
    expect(message.allowedMentions).toEqual({ parse: [], users: ["111111111111111111", "222222222222222222"] });
  });

  it("garde le rôle tant qu'un autre titre de champion est valable", () => {
    expect(shouldKeepChampionRole(0)).toBe(false);
    expect(shouldKeepChampionRole(1)).toBe(true);
  });
});
