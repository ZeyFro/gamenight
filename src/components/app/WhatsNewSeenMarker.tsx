"use client";

import { useEffect } from "react";
import { nextWhatsNewSeenAt, WHATS_NEW_SEEN_STORAGE_KEY } from "@/lib/home-whats-new-seen";

/**
 * Marque le bloc « Ça bouge sur The Tower » comme vu dès qu'il est rendu (retour Maxime du 16/12,
 * point 3) : écrit l'horodatage le plus récent dans `localStorage`, jamais en arrière dans le
 * temps. N'affiche rien ; `WhatsNewBadge.tsx` (menu) lit la même clé.
 */
export function WhatsNewSeenMarker({ latestAt }: { latestAt: string }) {
  useEffect(() => {
    try {
      const current = window.localStorage.getItem(WHATS_NEW_SEEN_STORAGE_KEY);
      window.localStorage.setItem(WHATS_NEW_SEEN_STORAGE_KEY, nextWhatsNewSeenAt(latestAt, current));
    } catch {
      // localStorage indisponible (navigation privée, quota) : la pastille reste simplement visible plus longtemps.
    }
  }, [latestAt]);
  return null;
}
