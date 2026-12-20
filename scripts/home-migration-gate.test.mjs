import { expect, it, vi } from "vitest";
import { run } from "./assert-migrations-applied.mjs";

const output = { log: vi.fn(), fail: vi.fn() };

it("bloque une cible maison absente ou mal configurée sans changer le mode Vercel", async () => {
  expect(await run({}, output)).toBe(0);
  expect(await run({ GAMENIGHT_MIGRATION_GATE: "strict" }, output)).toBe(1);
  expect(await run({ GAMENIGHT_MIGRATION_GATE: "typo" }, output)).toBe(1);
  expect(await run({ VERCEL_ENV: "preview", GAMENIGHT_MIGRATION_GATE: "strict" }, output)).toBe(0);
  expect(await run({ VERCEL_ENV: "production" }, output)).toBe(0);
  expect(await run({ VERCEL_ENV: "production", MIGRATION_GATE_ENFORCE: "true" }, output)).toBe(1);
});

it.skipIf(!process.env.TEST_DATABASE_URL)("valide les migrations du PostgreSQL jetable de CI sans Vercel", async () => {
  const url = new URL(process.env.TEST_DATABASE_URL);
  expect(["localhost", "127.0.0.1", "[::1]"]).toContain(url.hostname);
  expect(await run({ GAMENIGHT_MIGRATION_GATE: "strict", DATABASE_URL: url.href })).toBe(0);
});
