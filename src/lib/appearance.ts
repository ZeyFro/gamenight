/**
 * Apparence V5.2 (`NEW_DESIGN_ENABLED`) : mode clair ou sombre et couleur choisie par le joueur.
 *
 * Module pur, partagé entre le serveur (premier rendu, sans flash) et le navigateur (aperçu immédiat). La préférence
 * tient dans un cookie lisible par la page (`dark.8b5cf6`), jamais en base. Toute valeur inattendue redonne les
 * réglages par défaut : rien de libre ne passe du cookie au style.
 */
export type AppearanceMode = "dark" | "light";
export interface Appearance { mode: AppearanceMode; color: string }

export const APPEARANCE_COOKIE = "gn_apparence";
export const APPEARANCE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
export const DEFAULT_APPEARANCE: Appearance = { mode: "dark", color: "#8b5cf6" };

export const APPEARANCE_COLORS = [
  { label: "Violet", value: "#8b5cf6" },
  { label: "Corail", value: "#fa6e73" },
  { label: "Menthe", value: "#49ddb6" },
  { label: "Bleu", value: "#589aff" },
  { label: "Or", value: "#f8c451" },
] as const;

/** Couleurs des anciens thèmes de saison, proposées pendant leur période plutôt qu'imposées. */
export const SEASONAL_COLORS = { halloween: "#f2a65a", noel: "#f08b8b", "marathon-ete": "#74ddb5" } as const;

export function isNewDesignEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.NEW_DESIGN_ENABLED === "true";
}

/** GameNight V6 : exactement `true`, et seulement avec le nouveau design, dont elle reprend les variables CSS. */
export function isV6Enabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.V6_ENABLED === "true" && isNewDesignEnabled(env);
}

export function parseAppearance(value: string | undefined | null): Appearance {
  const match = /^(dark|light)\.([0-9a-f]{6})$/.exec(value ?? "");
  return match ? { mode: match[1] as AppearanceMode, color: `#${match[2]}` } : DEFAULT_APPEARANCE;
}

export function serializeAppearance({ mode, color }: Appearance): string {
  return `${mode}.${color.slice(1).toLowerCase()}`;
}

type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
const hex = (value: Rgb) => `#${value.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const blend = (from: Rgb, to: Rgb, amount: number) => from.map((v, i) => v + (to[i] - v) * amount) as unknown as Rgb;

function luminance(value: Rgb): number {
  const [r, g, b] = value.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}
export function contrastRatio(a: string, b: string): number {
  const [low, high] = [luminance(rgb(a)), luminance(rgb(b))].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

const INK = "#0b0a14";
const PAPER = "#ffffff";
const onColor = (background: string) => (contrastRatio(background, INK) >= contrastRatio(background, PAPER) ? INK : PAPER);

/** Éclaircit (sombre) ou fonce (clair) la couleur juste assez pour atteindre `ratio` sur `background`. */
function readable(color: string, background: string, target: string, ratio: number): string {
  for (let step = 0; step <= 20; step++) {
    const candidate = hex(blend(rgb(color), rgb(target), step / 20));
    if (contrastRatio(candidate, background) >= ratio) return candidate;
  }
  return target;
}

/** Fonds les plus défavorables derrière un texte d'accent, pour chaque mode (voir v5.css). */
const TEXT_BACKDROP = { dark: "#242438", light: "#e6e2f5" } as const;

/**
 * Variables CSS dérivées de la couleur choisie. `--accent` reste la couleur du TEXTE et des repères : elle est ajustée
 * pour garder un contraste d'au moins 4,5:1, même avec un noir ou un blanc. `--gn-brand` est la couleur exacte du joueur
 * (boutons, halos, image d'accueil).
 */
export function appearanceVariables({ mode, color }: Appearance): Record<string, string> {
  const toward = mode === "dark" ? PAPER : INK;
  const accent = readable(color, TEXT_BACKDROP[mode], toward, 5);
  return {
    "--gn-brand": color,
    "--gn-on-brand": onColor(color),
    "--accent": accent,
    "--accent-hover": hex(blend(rgb(accent), rgb(toward), 0.18)),
    "--accent-active": hex(blend(rgb(accent), rgb(color), 0.5)),
    "--accent-foreground": onColor(accent),
  };
}
