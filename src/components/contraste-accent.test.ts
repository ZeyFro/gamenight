// Sur un fond d'accent, le texte suit --accent-foreground : en thème sombre
// l'accent est clair et un texte blanc tombe à 2,8 de contraste (#1103).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(file);
    return /\.tsx$/.test(file) && !/\.test\.tsx$/.test(file) ? [file] : [];
  });
}

/** Une classe « fond d'accent » (au repos, au survol ou au focus) et « texte blanc » dans la même chaîne. */
function fautes(source: string): string[] {
  return (source.match(/["'`][^"'`\n]*["'`]/g) ?? []).filter((chaine) => {
    const classes = chaine.slice(1, -1).split(/\s+/);
    return classes.some((fond) => {
      const trouve = /^((?:[a-z-]+:)*)bg-accent(\/\d+)?$/.exec(fond);
      if (!trouve) return false;
      const etat = trouve[1];
      return classes.includes(`${etat}text-white`) || (classes.includes("text-white") && !classes.includes(`${etat}text-accent-foreground`));
    });
  });
}

describe("texte sur fond d'accent", () => {
  it("n'est jamais blanc en dur", () => {
    const fautifs = [...sources("src/app"), ...sources("src/components")]
      .filter((file) => fautes(readFileSync(file, "utf8")).length > 0)
      .map((file) => file.split(path.sep).join("/"));
    expect(fautifs).toEqual([]);
  });
});
