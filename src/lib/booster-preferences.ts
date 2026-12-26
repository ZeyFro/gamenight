import { useSyncExternalStore } from "react";

/** Réglages de l'ouverture des boosters, mémorisés sur l'appareil (`localStorage`). Cosmétiques : jamais envoyés au serveur. */
export type BoosterPreference = "sound" | "shake" | "anim";

const EVENT = "gamenight:booster-preference-change";
const storageKey = (name: BoosterPreference) => `gamenight:booster-${name}`;
/** Repli si le stockage est bloqué (navigation privée stricte) : le choix tient jusqu'au rechargement. */
const memory = new Map<string, string>();

function readItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

export function setBoosterPreference(name: BoosterPreference, enabled: boolean): void {
  const value = enabled ? "on" : "off";
  memory.set(storageKey(name), value);
  try {
    window.localStorage.setItem(storageKey(name), value);
  } catch {
    // Stockage indisponible : `memory` prend le relais.
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** `fallback` : valeur tant que rien n'est choisi sur cet appareil, et valeur du rendu serveur. */
export function useBoosterPreference(name: BoosterPreference, fallback: boolean): boolean {
  return useSyncExternalStore(
    subscribe,
    () => {
      const saved = readItem(storageKey(name));
      return saved === null ? fallback : saved === "on";
    },
    () => fallback,
  );
}

/** Réglage du système OU « Animations en pause » du menu (`MotionBackground`). */
export function isMotionReduced(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches || readItem("gamenight:ambient-motion") === "off";
}
