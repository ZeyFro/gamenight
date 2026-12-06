import { describe, expect, it } from "vitest";
import { getVotingState, votingBadgeLabel } from "./voting-state";

const now = 1_000_000_000;
const H = 3_600_000;

describe("getVotingState", () => {
  it("ouvert avec propositions", () => {
    expect(getVotingState({ closesAtMs: now + H, nowMs: now, proposalCount: 2 })).toBe("open");
  });
  it("ouvert sans proposition", () => {
    expect(getVotingState({ closesAtMs: now + H, nowMs: now, proposalCount: 0 })).toBe("open-empty");
  });
  it("fermé avec propositions", () => {
    expect(getVotingState({ closesAtMs: now - 4 * H, nowMs: now, proposalCount: 3 })).toBe("closed");
  });
  it("fermé sans proposition", () => {
    expect(getVotingState({ closesAtMs: now - 4 * H, nowMs: now, proposalCount: 0 })).toBe("closed-empty");
  });
  it("tout juste fermé (échéance == maintenant)", () => {
    expect(getVotingState({ closesAtMs: now, nowMs: now, proposalCount: 0 })).toBe("closed-empty");
    expect(getVotingState({ closesAtMs: now + 1, nowMs: now, proposalCount: 0 })).toBe("open-empty");
  });
});

describe("votingBadgeLabel", () => {
  it("jamais « Vote en cours » une fois fermé", () => {
    expect(votingBadgeLabel("closed")).toBe("Vote fermé");
    expect(votingBadgeLabel("closed-empty")).toBe("Vote fermé");
    expect(votingBadgeLabel("open")).toBe("Vote en cours");
    expect(votingBadgeLabel("open-empty")).toBe("Vote en cours");
  });
});
