import { hasUnseenWhatsNew, nextWhatsNewSeenAt } from "@/lib/home-whats-new-seen";

/**
 * Dernière mise à jour vue dans la fenêtre « Les nouveautés » : même mécanique que le bloc d'activité (`home-whats-new-seen.ts`), avec sa
 * propre clé. `localStorage`, donc propre à chaque appareil. Stockage refusé : la mémoire de la page suffit à ne pas insister.
 */
export const APP_UPDATE_SEEN_STORAGE_KEY = "gn:app-update-seen-at";

let memory: string | null = null;
const listeners = new Set<() => void>();

export function subscribeAppUpdateSeen(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readSeenAt(): string | null {
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(APP_UPDATE_SEEN_STORAGE_KEY);
  } catch {
    // Stockage refusé par le navigateur : seule la mémoire de la page compte.
  }
  return memory ? nextWhatsNewSeenAt(memory, stored) : stored;
}

export function isAppUpdateUnseen(publishedAt: string): boolean {
  return hasUnseenWhatsNew(publishedAt, readSeenAt());
}

export function markAppUpdateSeen(publishedAt: string): void {
  const next = nextWhatsNewSeenAt(publishedAt, readSeenAt());
  memory = next;
  try {
    window.localStorage.setItem(APP_UPDATE_SEEN_STORAGE_KEY, next);
  } catch {
    // Rien à garder d'une visite à l'autre : `canRememberAppUpdate` empêche alors l'ouverture automatique.
  }
  listeners.forEach((listener) => listener());
}

/** Faux si le navigateur ne retient rien : la fenêtre se rouvrirait à chaque visite, elle attend donc qu'on la demande. */
export function canRememberAppUpdate(): boolean {
  const probe = `${APP_UPDATE_SEEN_STORAGE_KEY}:essai`;
  try {
    window.localStorage.setItem(probe, "1");
    window.localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}
