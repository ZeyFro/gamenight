import { isNewDesignEnabled } from "@/lib/appearance";

/** T07 (`BOOSTER_SPECTACLE_ENABLED`) : séquence propre au Sommet et réglage « Animation » des boosters. */
export function isBoosterSpectacleEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.BOOSTER_SPECTACLE_ENABLED === "true";
}

/** V06 (`APP_THEMES_ENABLED`) : packs de thème, skins de barre d'XP, animations de victoire. Sans `NEW_DESIGN_ENABLED`, éteint. */
export function isAppThemesEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.APP_THEMES_ENABLED === "true" && isNewDesignEnabled(env);
}
