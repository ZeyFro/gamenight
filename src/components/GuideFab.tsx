"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * "?" flottant (Sprint 2 PR-B, U2) — accès permanent à `/guide` depuis
 * n'importe quelle page, monté dans le layout racine plutôt que
 * dupliqué par page. `bottom-20` sur mobile pour rester au-dessus de
 * `BottomNav` (fixe, ~56-72px + zone de sécurité), `lg:bottom-6` sur
 * desktop où `BottomNav` ne s'affiche pas.
 *
 * A15 (audit visuel du 23/11/2026) : masqué sur l'accueil et son aperçu, où
 * il flottait au-dessus du contenu alors que le guide est déjà accessible
 * depuis la navigation ; il reste sur toutes les autres pages.
 */
export function GuideFab() {
  const pathname = usePathname();
  if (pathname === "/" || pathname === "/accueil-v2") return null;
  return (
    <Link
      href="/guide"
      aria-label="Comment ça marche"
      title="Comment ça marche"
      className="fixed bottom-20 right-4 z-40 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface text-lg font-semibold text-foreground shadow-lg transition-colors hover:bg-surface-hover hover:border-border-hover lg:bottom-6"
    >
      ?
    </Link>
  );
}
