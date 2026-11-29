import "./instrumentation-client";
import { z } from "zod";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

it("n'appelle pas Function pendant une validation Zod sous CSP stricte", () => {
  let functionConstructorCalls = 0;
  function CspBlockedFunction() {
    functionConstructorCalls += 1;
    throw new Error("Violation CSP simulée : script-src bloque eval");
  }
  vi.stubGlobal("Function", CspBlockedFunction);

  const parsed = z.object({ name: z.string() }).parse({ name: "GameNight" });

  expect(parsed).toEqual({ name: "GameNight" });
  expect(functionConstructorCalls).toBe(0);
});
