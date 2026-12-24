/** Animations du bilan : préférence de l'appareil (`localStorage`), allumées par défaut. `prefers-reduced-motion` l'emporte toujours. */
const STORAGE_KEY = "gamenight:bilan-animations";
const CHANGE_EVENT = "gamenight:bilan-animations-change";
const REDUCED = "(prefers-reduced-motion: reduce)";
/** Repli quand le stockage est refusé (navigation privée stricte) : le choix vaut alors jusqu'au rechargement. */
let choice: "on" | "off" | null = null;

export function isRecapMotionEnabled(): boolean {
  if (window.matchMedia(REDUCED).matches) return false;
  if (choice === null) {
    try {
      choice = window.localStorage.getItem(STORAGE_KEY) === "off" ? "off" : "on";
    } catch {
      choice = "on"; // Stockage refusé : la valeur par défaut.
    }
  }
  return choice === "on";
}

export function setRecapMotionEnabled(enabled: boolean): void {
  choice = enabled ? "on" : "off";
  try {
    window.localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // Stockage refusé : `choice` garde la préférence en mémoire.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeRecapMotion(notify: () => void): () => void {
  const media = window.matchMedia(REDUCED);
  window.addEventListener(CHANGE_EVENT, notify);
  media.addEventListener("change", notify);
  return () => {
    window.removeEventListener(CHANGE_EVENT, notify);
    media.removeEventListener("change", notify);
  };
}
