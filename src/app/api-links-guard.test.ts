import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Un lien Next vers une route `/api/` l'appelle deux fois (préchargement, puis clic) : la liaison Steam en
 * perdait son `state` (#1198). Utiliser une balise `<a>`. */
const NEXT_LINK_TO_API = /<(?:Link|ButtonLink|MotionLink)\b[^>]*?href=\{?["'`]\/api\//;

const src = path.resolve(__dirname, "..");
const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"));

describe("liens vers les routes /api", () => {
  it("n'utilisent jamais un lien Next", () => {
    expect(files.length).toBeGreaterThan(50);
    expect(files.filter((file) => NEXT_LINK_TO_API.test(readFileSync(path.join(src, file), "utf8")))).toEqual([]);
  });
});
