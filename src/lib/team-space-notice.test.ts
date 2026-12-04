import { describe, expect, it } from "vitest";
import { decideTeamSpaceNotice, type TeamSpaceRow } from "./team-space-notice";

const space: TeamSpaceRow = {
  guildId: "111111111111111111", channelId: "222222222222222222", voiceChannelId: "333333333333333333",
  archived: false, deletedAt: null,
};

describe("decideTeamSpaceNotice", () => {
  it("membre avec espace : liens texte et vocal", () => {
    expect(decideTeamSpaceNotice({ enabled: true, isMember: true, space })).toEqual({
      textUrl: "https://discord.com/channels/111111111111111111/222222222222222222",
      voiceUrl: "https://discord.com/channels/111111111111111111/333333333333333333",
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
  it("vocal absent : lien texte seul", () => {
    expect(decideTeamSpaceNotice({ enabled: true, isMember: true, space: { ...space, voiceChannelId: null } })?.voiceUrl).toBeNull();
  });
});
