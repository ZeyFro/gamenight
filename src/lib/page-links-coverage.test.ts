import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Garde « aucune page livrée sans lien d'accès » (audit téléphone et liens du 23/11/2026 : `/projets`, `/soutiens` et
 * `/bibliotheque/plateformes` existaient mais aucune page n'y menait). Toute page statique doit être CITÉE (lien, redirection,
 * constante de navigation) par un fichier source autre que son propre dossier, sauf exception ci-dessous AVEC sa raison.
 * Un lien derrière un interrupteur compte : la page est 404 tant que l'interrupteur est éteint, le lien l'est aussi.
 */
const files = execFileSync("git", ["ls-files", "src"], { encoding: "utf8" }).split("\n").filter(Boolean);
const pages = files.filter((file) => /^src\/app\/(?!api\/).*\/page\.tsx$/.test(file));
const routeOf = (file: string) => file.replace(/^src\/app/, "").replace(/\/page\.tsx$/, "") || "/";
const staticRoutes = pages.map(routeOf).filter((route) => route !== "/" && !route.includes("["));
const sources = files.filter((file) => /\.(ts|tsx)$/.test(file) && !/\.test\.tsx?$/.test(file));

/** Pages volontairement sans lien d'accès direct. */
const SANS_LIEN: Record<string, string> = {
  "/accueil-v2": "page de comparaison facultative (HOME_V2_ENABLED), non destinée aux membres",
  "/admin/discord-commands": "console temporaire d’enregistrement des commandes, ouverte par son adresse puis éteinte (docs/SOIREE_ACTIVATION.md § 9 sexies)",
  "/admin/messages": "ancienne adresse conservée : redirige vers l’onglet correspondant de /admin",
  "/admin/superlatifs": "ancienne adresse conservée : redirige vers l’onglet correspondant de /admin",
  "/admin/tower-layout": "outil du propriétaire Tower, ouvert par son adresse ; écriture suspendue (audit V4-25)",
  "/admin/tower-onboarding-panel": "console du propriétaire Tower, sans lien membre ; publication manuelle protégée (C006)",
  "/missions": "lien ajouté au menu par la PR de navigation, page fermée par MISSIONS_ENABLED ; retirer cette ligne avec ce lien",
};

/** Un nom de page cité dans un commentaire n’est pas un lien. */
const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

/** Comparer le chemin actif ne donne aucun accès à la page. */
const withoutPathnameComparisons = (source: string) =>
  source.replace(/\b(?:path|pathname)\s*(?:===?|!==?)\s*(["'`])\/[^"'\x60\r\n]*\1/g, "");

/**
 * Contenu nettoyé lu UNE fois par fichier. Sans ce cache, `cited()` relisait chaque source
 * pour chaque route (≈ 130 routes × 900 fichiers) : ~8 s en local, au-delà du délai par
 * défaut de 5 s du test, qui échouait donc sans qu’aucune page ne soit réellement orpheline.
 */
const cleanedSources = new Map<string, string>();
function sourceText(file: string): string {
  const cached = cleanedSources.get(file);
  if (cached !== undefined) return cached;
  const text = withoutPathnameComparisons(withoutComments(readFileSync(file, "utf8")));
  cleanedSources.set(file, text);
  return text;
}

const routePattern = (route: string) => new RegExp(`["'\`]${route.replace(/[/.-]/g, "\\$&")}(?=["'\`?#/]|\\$\\{)`);

function cited(route: string): string[] {
  const own = `src/app${route}/`;
  const pattern = routePattern(route);
  return sources.filter((file) => !file.startsWith(own) && pattern.test(sourceText(file)));
}

describe("aucune page livrée sans lien d'accès", () => {
  it("distingue le chemin actif d'un lien entrant", () => {
    const pattern = routePattern("/accueil-v2");
    const comparison = 'pathname === "/accueil-v2" || path !== "/accueil-v2"';
    expect(pattern.test(withoutPathnameComparisons(comparison))).toBe(false);
    expect(pattern.test(withoutPathnameComparisons(`${comparison}; <Link href="/accueil-v2" />`))).toBe(true);
  });

  it("chaque page statique est citée par un autre fichier, ou listée avec sa raison", () => {
    const orphans = staticRoutes.filter((route) => !(route in SANS_LIEN) && cited(route).length === 0);
    expect(orphans).toEqual([]);
  });
  it("une exception listée n'est jamais devenue inutile (page disparue ou désormais liée)", () => {
    for (const route of Object.keys(SANS_LIEN)) {
      expect(staticRoutes, `${route} n'existe plus : retirer l'exception`).toContain(route);
      expect(cited(route), `${route} est maintenant lié : retirer l'exception`).toEqual([]);
    }
  });
});
