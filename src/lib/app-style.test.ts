import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appearanceVariables, contrastRatio } from "@/lib/appearance";
import { DEFAULT_APP_STYLE, PACKS, XP_SKINS, parseAppStyle, serializeAppStyle } from "@/lib/app-style";
import { AURAS } from "@/lib/auras";
import { PROFILE_COSMETICS } from "@/lib/profile-cosmetics";
import { XP_SHOP_ITEMS } from "@/lib/xp-shop";
import { isAppThemesEnabled, isBoosterSpectacleEnabled } from "@/lib/spectacle-flags";

const css = readFileSync("src/app/app-themes.css", "utf8");
const v5 = readFileSync("src/app/v5.css", "utf8");
const globals = readFileSync("src/app/globals.css", "utf8");
const MODES = ["dark", "light"] as const;

/** Variables `--x: #rrggbb` du premier bloc dont le sélecteur est exactement `selector`. */
function variables(source: string, selector: string): Record<string, string> {
  const start = source.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`bloc absent : ${selector}`);
  const block = source.slice(start, source.indexOf("}", start));
  return Object.fromEntries([...block.matchAll(/(--[a-z-]+):\s*(#[0-9a-f]{6})\b/g)].map((m) => [m[1], m[2]]));
}

/** Thème de base du mode, puis le pack par-dessus. */
function theme(pack: string, mode: (typeof MODES)[number]) {
  const light = mode === "light" ? variables(v5, 'html.gn-v5[data-gn-mode="light"]') : {};
  const base = { ...variables(globals, ":root"), ...variables(v5, "html.gn-v5"), ...light };
  if (pack === "classique") return base;
  const dark = variables(css, `html.gn-v5[data-gn-pack="${pack}"]`);
  return { ...base, ...dark, ...(mode === "light" ? variables(css, `html.gn-v5[data-gn-pack="${pack}"][data-gn-mode="light"]`) : {}) };
}

const SURFACES = ["--background", "--surface", "--surface-hover"] as const;
const packs = PACKS.filter((pack) => pack.id !== "classique").flatMap((pack) => MODES.map((mode) => [pack.id, mode] as const));

describe("contrastes des packs", () => {
  it.each(packs)("%s %s : texte, texte discret et couleur choisie à 4,5:1 sur les trois fonds", (pack, mode) => {
    const colors = theme(pack, mode);
    const accents = [...PACKS.map((p) => p.color), "#000000", "#ffffff", "#ff0000", "#0000ff", "#ffff00"]
      .map((color) => appearanceVariables({ mode, color })["--accent"]);
    for (const surface of SURFACES) {
      for (const text of ["--foreground", "--muted", "--faint"]) {
        expect(contrastRatio(colors[text], colors[surface]), `${text} sur ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
      for (const accent of accents) expect(contrastRatio(accent, colors[surface]), `${accent} sur ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  // Les teintes d'alerte viennent du thème de base : un pack ne doit pas les rendre moins lisibles que lui.
  it.each(packs)("%s %s : erreur et avertissement pas moins lisibles que le thème de base", (pack, mode) => {
    const colors = theme(pack, mode);
    const base = theme("classique", mode);
    for (const surface of SURFACES) {
      for (const text of ["--destructive", "--destructive-hover", "--warning"]) {
        expect(contrastRatio(colors[text], colors[surface])).toBeGreaterThanOrEqual(Math.min(4.5, contrastRatio(base[text], base[surface])));
      }
    }
  });

  it.each(packs)("%s %s : le skin Zénith se détache du fond (3:1)", (_, mode) => {
    const stops = /data-gn-xp="aurore"\] :is[^{]+\{ background: linear-gradient\(90deg, ([^)]+)\)/.exec(css)![1].split(", ");
    for (const { id } of PACKS) for (const stop of stops) expect(contrastRatio(stop, theme(id, mode)["--surface"])).toBeGreaterThanOrEqual(3);
  });
});

describe("réglage gardé sur l'appareil", () => {
  it("aller-retour, et toute valeur inconnue redonne « classique »", () => {
    const style = { pack: "ocean", xp: "rayures", victory: "feux" } as const;
    expect(parseAppStyle(serializeAppStyle(style))).toEqual(style);
    for (const value of [undefined, null, "", "x.y.z", "ocean\" onload=1", "<b>.</b>.."]) expect(parseAppStyle(value)).toEqual(DEFAULT_APP_STYLE);
  });

  it("chaque skin autre que « classique » a sa règle, aucun sélecteur sans attribut posé par le serveur", () => {
    for (const { id } of XP_SKINS.slice(1)) expect(css).toContain(`data-gn-xp="${id}"`);
    const selectors = css.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((line) => line.startsWith("html"));
    expect(selectors.length).toBeGreaterThan(0);
    for (const line of selectors) expect(line).toMatch(/^html\.gn-v5\[data-gn-(pack|xp)=/);
  });
});

it("aucun pack ni skin gratuit ne porte le nom d'un objet du catalogue", () => {
  const sold = new Set([...PROFILE_COSMETICS, ...AURAS, ...XP_SHOP_ITEMS].map((item) => item.name));
  for (const { id, label } of [...PACKS, ...XP_SKINS]) if (id !== "classique") expect(sold, label).not.toContain(label);
});

describe("interrupteurs", () => {
  it("éteints par défaut ; seule la valeur exacte `true` allume, et les thèmes exigent le nouveau design", () => {
    expect(isBoosterSpectacleEnabled({})).toBe(false);
    expect(isBoosterSpectacleEnabled({ BOOSTER_SPECTACLE_ENABLED: "1" })).toBe(false);
    expect(isBoosterSpectacleEnabled({ BOOSTER_SPECTACLE_ENABLED: "true" })).toBe(true);
    expect(isAppThemesEnabled({ APP_THEMES_ENABLED: "true" })).toBe(false);
    expect(isAppThemesEnabled({ NEW_DESIGN_ENABLED: "true" })).toBe(false);
    expect(isAppThemesEnabled({ APP_THEMES_ENABLED: "true", NEW_DESIGN_ENABLED: "true" })).toBe(true);
  });
});
