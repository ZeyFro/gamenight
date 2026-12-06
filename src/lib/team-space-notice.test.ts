import { describe, expect, it } from "vitest";
import { decideTeamSpaceNotice, type TeamSpaceRow } from "./team-space-notice";

const space: TeamSpaceRow = {
  guildId: "111111111111111111", channelId: "222222222222222222",
  archived: false, deletedAt: null,
};

describe("decideTeamSpaceNotice", () => {
  it("membre avec espace : lien du salon, SANS vocal", () => {
    expect(decideTeamSpaceNotice({ enabled: true, isMember: true, space })).toEqual({
      textUrl: "https://discord.com/channels/111111111111111111/222222222222222222",
    });
  });
  it("équipe sans espace : rien", () => {
    expect(decideTeamSpaceNotice({ enabled: true, isMember: true, space: null })).toBeNull();
    expect(decideTeamSpaceNotice({ enabled: true, isMember: true, space: undefined })).toBeNull();
  });
  it("fonctionnalité éteinte : rien", () => {
    expect(decideTeamSpaceNotice({ enabled: false, isMember: true, space })).toBeNull();
  });
  it("non-membre : rien, aucun identifiant", () => {
    expect(decideTeamSpaceNotice({ enabled: true, isMember: false, space })).toBeNull();
  });
  it("espace archivé, supprimé ou identifiant invalide : rien", () => {
    expect(decideTeamSpaceNotice({ enabled: true, isMember: true, space: { ...space, archived: true } })).toBeNull();
    expect(decideTeamSpaceNotice({ enabled: true, isMember: true, space: { ...space, deletedAt: new Date(0) } })).toBeNull();
    expect(decideTeamSpaceNotice({ enabled: true, isMember: true, space: { ...space, channelId: "abc" } })).toBeNull();
  });
  it("une ancienne ligne qui garde un vocal ne le fait jamais apparaître", () => {
    const legacy = { ...space, voiceChannelId: "333333333333333333" } as TeamSpaceRow;
    expect(decideTeamSpaceNotice({ enabled: true, isMember: true, space: legacy })).toEqual({
      textUrl: "https://discord.com/channels/111111111111111111/222222222222222222",
    });
    expect(JSON.stringify(decideTeamSpaceNotice({ enabled: true, isMember: true, space: legacy }))).not.toContain("333333333333333333");
  });
});
