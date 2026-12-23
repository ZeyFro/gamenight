import { expect, it } from "vitest";
import { isV6Enabled } from "./v6";

it("la V6 exige les deux interrupteurs, exactement « true »", () => {
  expect(isV6Enabled({ V6_ENABLED: "true", NEW_DESIGN_ENABLED: "true" })).toBe(true);
  expect(isV6Enabled({ V6_ENABLED: "true" })).toBe(false);
  for (const value of [undefined, "", "1", "TRUE", "false"]) expect(isV6Enabled({ V6_ENABLED: value, NEW_DESIGN_ENABLED: "true" })).toBe(false);
});
