import { describe, expect, it } from "vitest";
import { hintsSlow } from "./slow-device";

describe("indices du navigateur", () => {
  it("au moindre doute, la version complète", () => {
    expect(hintsSlow({})).toBe(false);
    expect(hintsSlow({ hardwareConcurrency: 4, deviceMemory: 4, connection: { saveData: false } })).toBe(false);
  });
  it.each([{ hardwareConcurrency: 2 }, { deviceMemory: 2 }, { connection: { saveData: true } }])("%o : lent", (hints) => {
    expect(hintsSlow(hints)).toBe(true);
  });
});
