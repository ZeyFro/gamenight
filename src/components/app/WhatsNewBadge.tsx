"use client";

import { useSyncExternalStore } from "react";
import { hasUnseenWhatsNew, WHATS_NEW_SEEN_STORAGE_KEY } from "@/lib/home-whats-new-seen";

/**
 * Pastille « nouveau » sur l'entrée de menu « Ce soir » (retour Maxime du 16/12, point 3) : visible
 * tant que l'utilisateur n'a pas ouvert la page d'accueil depuis la dernière nouveauté publique.
 * `localStorage` seul (pas de nouvelle table). `useSyncExternalStore` (même pattern que
 * `MotionBackground.tsx`) évite tout `setState` dans un effet : le serveur rend toujours sans
 * pastille (`localStorage` n'existe pas côté serveur), la valeur client arrive après hydratation.
 */
function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}
const serverSnapshot = () => null;

export function WhatsNewBadge({ latestAt }: { latestAt: string | null }) {
  const seenAt = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(WHATS_NEW_SEEN_STORAGE_KEY);
      } catch {
        return null;
      }
    },
    serverSnapshot
  );

  if (!hasUnseenWhatsNew(latestAt, seenAt)) return null;
  return (
    <span
      aria-label="Nouveau"
      className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent lg:right-2.5 lg:top-1/2 lg:-translate-y-1/2"
    />
  );
}
