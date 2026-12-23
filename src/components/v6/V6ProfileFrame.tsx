"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

/** Pages du profil qui ont leur propre écran V6 : elles s'affichent sans l'en-tête ni les onglets du profil. */
const OWN_SCREEN: ReadonlySet<string> = new Set(["/profil/boutique"]);

/** `page` : la page seule ; `children` : la même page dans le cadre actuel du profil. */
export function V6ProfileFrame({ page, children }: { page: ReactNode; children: ReactNode }) {
  return <>{OWN_SCREEN.has(usePathname()) ? page : children}</>;
}
