import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Gardes statiques des cartes (docs/CARTES_MISSIONS_ECRANS.md) :
 *  - un booster ne s'ouvre QUE par `openBoosterAction` (POST) : jamais par une page, une route, un cron ou un autre service ;
 *  - une carte ne se fabrique QUE par `craftCardAction` : un seul chemin, le tirage au hasard de `craftMissingCard` ;
 *  - `listCraftableMissingIds` (identifiants de cartes manquantes) ne sert qu'à ce tirage ;
 *  - `getAlbum` (qui renvoie aussi les cartes non possédées) n'est branché à aucun écran : passer par `screen-reads.ts`.
 */

const ALLOWED: Record<string, string[]> = {
  openBooster: ["src/app/cartes/actions.ts", "src/lib/tcg/booster-service.ts"],
  craftMissingCard: ["src/app/cartes/actions.ts", "src/lib/tcg/duplicate-service.ts"],
  listCraftableMissingIds: ["src/lib/tcg/catalogue-counts.ts", "src/lib/tcg/duplicate-service.ts"],
  getAlbum: ["src/lib/tcg/album-service.ts"],
};

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
}

/** Appel, import (même renommé) ou accès par espace de noms. Une simple mention dans un texte n'est pas un usage. */
function uses(source: string, name: string): boolean {
  return new RegExp(`\\b${name}\\s*(?:\\(|,|\\}|as\\b)|\\.\\s*${name}\\b`).test(stripComments(source));
}

/** Une action appelée hors d'un composant client s'exécuterait pendant le rendu, donc sur un simple GET. */
function callsActionOnServer(source: string, action: string): boolean {
  const code = stripComments(source);
  return !/^\s*["']use client["']/.test(code) && new RegExp(`\\b${action}\\s*\\(`).test(code);
}

const files = readdirSync("src", { recursive: true, encoding: "utf8" })
  .map((path) => `src/${path.replaceAll("\\", "/")}`)
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))
  .map((path) => ({ path, source: readFileSync(path, "utf8") }));

describe("garde : ouverture des boosters et cartes manquantes", () => {
  it.each(Object.entries(ALLOWED))("%s n'est utilisé que par les fichiers prévus", (name, allowed) => {
    expect(files.filter(({ source }) => uses(source, name)).map(({ path }) => path).sort()).toEqual(allowed);
  });

  it.each(["openBoosterAction", "craftCardAction"])("%s n'est jamais appelée pendant un rendu serveur", (action) => {
    const offenders = files.filter(({ path, source }) => path !== "src/app/cartes/actions.ts" && callsActionOnServer(source, action));
    expect(offenders.map(({ path }) => path)).toEqual([]);
  });

  it("la garde détecte bien les contournements", () => {
    for (const source of [
      `import { openBooster } from "x";`, `import { openBooster as ouvrir } from "x";`, `import { a, openBooster, b } from "x";`,
      `import * as svc from "x"; run(svc.openBooster);`, `const { openBooster } = await import("x");`, `await openBooster(id)`,
    ]) expect(uses(source, "openBooster"), source).toBe(true);
    for (const source of [`// openBooster(id)`, `/* openBooster(id) */`, `const t = "booster ouvert (openBooster)";`, `openBoosterAction()`]) {
      expect(uses(source, "openBooster"), source).toBe(false);
    }
    expect(callsActionOnServer(`export default async function Page() { await openBoosterAction(); }`, "openBoosterAction")).toBe(true);
    expect(callsActionOnServer(`"use client";\nonClick={() => openBoosterAction()}`, "openBoosterAction")).toBe(false);
    expect(callsActionOnServer(`<Bouton action={openBoosterAction} />`, "openBoosterAction")).toBe(false);
  });
});
