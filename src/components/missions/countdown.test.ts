import { describe, expect, it } from "vitest";
import { formatCountdown, minutesLeft } from "./countdown";

describe("compte à rebours", () => {
  it.each([
    [0, "moins d’une minute"], [1, "1 min"], [59, "59 min"], [60, "1 h"], [125, "2 h 5 min"], [1440, "1 j"], [1445, "1 j"], [6 * 1440 + 180, "6 j 3 h"],
  ])("%i minutes : %s", (minutes, text) => expect(formatCountdown(minutes)).toBe(text));

  it("n'est jamais négatif", () => {
    expect(minutesLeft(1_000, 500_000)).toBe(0);
    expect(minutesLeft(179_999, 0)).toBe(2);
  });
});
