import "server-only";
import { cookies } from "next/headers";
import { APPEARANCE_COOKIE, isNewDesignEnabled, parseAppearance, type Appearance } from "@/lib/appearance";

/** Préférence du visiteur, ou `null` quand le nouveau design est éteint (aucun cookie lu). */
export async function readAppearance(): Promise<Appearance | null> {
  if (!isNewDesignEnabled()) return null;
  return parseAppearance((await cookies()).get(APPEARANCE_COOKIE)?.value);
}
