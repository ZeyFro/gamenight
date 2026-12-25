import "server-only";
import { cookies } from "next/headers";
import { APPEARANCE_COOKIE, isNewDesignEnabled, parseAppearance, type Appearance } from "@/lib/appearance";
import { APP_STYLE_COOKIE, parseAppStyle, type AppStyle } from "@/lib/app-style";
import { isAppThemesEnabled } from "@/lib/spectacle-flags";

/** Préférence du visiteur, ou `null` quand le nouveau design est éteint (aucun cookie lu). */
export async function readAppearance(): Promise<Appearance | null> {
  if (!isNewDesignEnabled()) return null;
  return parseAppearance((await cookies()).get(APPEARANCE_COOKIE)?.value);
}

/** Pack, barre d'XP et victoire (V06), ou `null` quand l'interrupteur est éteint (aucun cookie lu). */
export async function readAppStyle(): Promise<AppStyle | null> {
  if (!isAppThemesEnabled()) return null;
  return parseAppStyle((await cookies()).get(APP_STYLE_COOKIE)?.value);
}
