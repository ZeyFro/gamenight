import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NAV_LINKS, SECTION_TABS } from "@/components/nav-links";

/**
 * Garde « navigation jamais figée » (bug F5, lot 1).
 *
 * Les liens du menu avaient `prefetch={false}` : le squelette `loading.tsx`
 * n'était alors jamais préchargé, aucun état d'attente n'existait, et un clic
 * sur un onglet dont le serveur répondait lentement laissait l'écran immobile
 * jusqu'au F5 (qui, lui, diffuse le squelette dès le premier octet). Ce test
 * fige les trois conditions qui l'empêchent : liens préchargés, retour d'attente
 * dans le lien, squelette racine présent.
 */
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("navigation : jamais d'écran figé", () => {
  it.each([
    "src/components/BottomNav.tsx",
    "src/components/app/Sidebar.tsx",
    "src/components/ui/TabLink.tsx",
    "src/components/nav-links.tsx",
    "src/components/SectionTabs.tsx",
  ])("%s ne désactive pas le préchargement des liens du menu", (file) => {
    expect(read(file)).not.toMatch(/prefetch=\{false\}/);
  });

  it.each([
    "src/components/BottomNav.tsx",
    "src/components/app/Sidebar.tsx",
    "src/components/ui/TabLink.tsx",
  ])("%s affiche l'attente du lien (LinkPending)", (file) => {
    expect(read(file)).toContain("<LinkPending />");
  });

  it("le squelette racine existe : toute page du menu a un repli de chargement", () => {
    expect(existsSync(join(process.cwd(), "src/app/loading.tsx"))).toBe(true);
    expect(existsSync(join(process.cwd(), "src/app/error.tsx"))).toBe(true);
    for (const href of [...NAV_LINKS.map((l) => l.href), ...SECTION_TABS.flatMap((s) => s.tabs.map((t) => t.href))]) {
      const dir = href === "/" ? "src/app" : `src/app${href}`;
      expect(existsSync(join(process.cwd(), dir, "page.tsx")), `${href} : page.tsx`).toBe(true);
    }
  });
});
