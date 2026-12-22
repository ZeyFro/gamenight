import { describe, expect, it } from "vitest";
import { formatCountdown } from "./countdown";

describe("formatCountdown", () => {
  it.each([
    [0, "0 min"], [-5, "0 min"], [1, "1 min"], [60 * 60_000, "1 h 0 min"],
    [(5 * 1440 + 4 * 60 + 12) * 60_000, "5 j 4 h 12 min"], [1440 * 60_000, "1 j 0 h 0 min"],
  ])("%i ms : %s", (ms, expected) => expect(formatCountdown(ms)).toBe(expected));
});
