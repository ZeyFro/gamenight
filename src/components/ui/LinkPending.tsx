"use client";

import { useLinkStatus } from "next/link";

/**
 * Retour immédiat pendant qu'un lien navigue. À placer DANS un `Link`
 * (`useLinkStatus` lit le lien parent) : tant que la page cible n'a pas répondu,
 * un petit anneau tourne dans le coin du lien et le nom accessible annonce
 * « Chargement… ». Hors d'un `Link` il ne rend rien. C'est le filet des liens
 * dont le squelette `loading.tsx` n'est pas encore préchargé (premier clic juste
 * après l'arrivée, réseau lent) : sans lui, un serveur lent donnait l'impression
 * d'une navigation bloquée jusqu'au F5.
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span data-nav-pending role="status" className="pointer-events-none absolute right-1.5 top-1.5">
      <span aria-hidden className="block h-3 w-3 animate-spin rounded-full border-2 border-border border-t-accent" />
      <span className="sr-only">Chargement…</span>
    </span>
  );
}
