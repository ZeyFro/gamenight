import { describe, expect, it } from "vitest";
import { partitionSessionList } from "./session-list-sections";

describe("partitionSessionList", () => {
  it("retire les soirées passées de À venir et garde le vote échu pour son organisateur", () => {
    const now = new Date("2026-12-13T23:24:00Z");
    const sessions = [
      { id: "future", date: new Date("2026-12-14T20:00:00Z"), votingDeadline: new Date("2026-12-14T19:00:00Z"), status: "VOTING", createdById: "owner" },
      { id: "expired-vote-owner", date: new Date("2026-12-14T20:00:00Z"), votingDeadline: new Date("2026-12-13T19:00:00Z"), status: "VOTING", createdById: "owner" },
      { id: "expired-owner", date: new Date("2026-12-08T19:00:00Z"), votingDeadline: null, status: "VOTING", createdById: "owner" },
      { id: "expired-guest", date: new Date("2026-12-08T19:00:00Z"), votingDeadline: null, status: "VOTING", createdById: "other" },
      { id: "closed-scheduled", date: new Date("2026-12-14T20:00:00Z"), votingDeadline: new Date("2026-12-13T19:00:00Z"), status: "SCHEDULED", createdById: "owner" },
      { id: "past-scheduled", date: new Date("2026-12-08T19:00:00Z"), votingDeadline: null, status: "SCHEDULED", createdById: "owner" },
    ];
    const result = partitionSessionList(sessions, "owner", now);
    expect(result.upcoming.map((session) => session.id)).toEqual(["future", "closed-scheduled"]);
    expect(result.pastVotingToClose.map((session) => session.id)).toEqual(["expired-vote-owner", "expired-owner"]);
  });
});
