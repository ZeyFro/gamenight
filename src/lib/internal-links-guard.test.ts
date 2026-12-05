import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LEGACY_REDIRECTS } from "./legacy-redirects";

/**
 * Garde « aucun lien interne vers une route inexistante » pour /recap, /dettes et /chat (404 constatés).
 * /recap n'existe que sous /recap/[year]/[month] ; /dettes et /chat n'ont pas de page (seulement des actions serveur).
 */
const files = execFileSync("git", ["ls-files", "src"], { encoding: "utf8" }).split("\n").filter(Boolean);
const routes = files
  .filter((file) => /^src\/app(\/.*)?\/(page\.tsx|route\.ts)$/.test(file))
  .map((file) => file.replace(/^src\/app/, "").replace(/\/(page\.tsx|route\.ts)$/, "") || "/");
const sources = files.filter((file) => /\.(ts|tsx)$/.test(file) && !/\.test\.tsx?$/.test(file) && file !== "src/lib/legacy-redirects.ts");

const toRegExp = (route: string) =>
  new RegExp("^" + route.split("/").map((part) => (part.startsWith("[") ? "[^/]+" : part.replace(/[.*+?^${}()|\\]/g, "\\$&"))).join("/") + "$");
const matchers = routes.map(toRegExp);
const exists = (path: string) => matchers.some((matcher) => matcher.test(path));

/** Littéraux de chemin commençant par /recap, /dettes ou /chat, `${…}` remplacé par un segment. */
function linksIn(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/["'`](\/(?:recap|dettes|chat)(?:\/[^"'`\s?#]*)?)(?=["'`?#\s])/g)) {
    found.push(match[1].replace(/\$\{[^}]*\}/g, "x"));
  }
  return found;
}

describe("liens internes vers /recap, /dettes et /chat", () => {
  it("le détecteur repère un lien cassé et accepte un lien valide", () => {
    expect(linksIn('<Link href="/dettes">')).toEqual(["/dettes"]);
    expect(linksIn("href={`/recap/${y}/${m}`}")).toEqual(["/recap/x/x"]);
    expect(exists("/recap/x/x")).toBe(true);
    expect(exists("/recap")).toBe(false);
    expect(exists("/dettes")).toBe(false);
    expect(exists("/chat")).toBe(false);
  });

  it("aucun fichier source ne cite une de ces routes si elle n'existe pas", () => {
    const broken: string[] = [];
    for (const file of sources) {
      for (const link of linksIn(readFileSync(file, "utf8"))) if (!exists(link)) broken.push(`${file} : ${link}`);
    }
    expect(broken).toEqual([]);
  });

  it("les adresses sans page redirigent vers une page qui existe", () => {
    for (const { source, destination } of LEGACY_REDIRECTS) {
      expect(exists(source.replace(/:[a-z]+/g, "x")), `${source} a une page : retirer la redirection`).toBe(false);
      expect(exists(destination), `${destination} n'existe pas`).toBe(true);
    }
  });
});
