// Un seul repère « contenu principal » par page : le layout (ou le cadre V6) le
// fournit déjà. Un <main> de plus dans une page l'imbrique, et le lecteur
// d'écran annonce deux contenus principaux.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SHELLS = ["src/app/layout.tsx", "src/components/v6/V6Shell.tsx"];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(file);
    return /\.tsx$/.test(file) && !/\.test\.tsx$/.test(file) ? [file] : [];
  });
}

describe("repère <main>", () => {
  it("n'est posé que par le layout et le cadre V6", () => {
    const fautifs = [...sources("src/app"), ...sources("src/components")]
      .map((file) => file.split(path.sep).join("/"))
      .filter((file) => !SHELLS.includes(file) && /<main[\s>]/.test(readFileSync(file, "utf8").replace(/\/\/.*|\/?\*.*/g, "")));
    expect(fautifs).toEqual([]);
  });
});
