"use client";

import { useSyncExternalStore } from "react";
import { APPEARANCE_COOKIE, APPEARANCE_COOKIE_MAX_AGE, appearanceVariables, parseAppearance, serializeAppearance, type Appearance } from "@/lib/appearance";

const EVENT = "gamenight:appearance-change";

/** Lu sur la page, pas dans le cookie : le choix reste visible même si le navigateur refuse les cookies. */
const current = () => document.documentElement.dataset.gnAppearance ?? "";

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

export function useAppearance(initial: Appearance): Appearance {
  return parseAppearance(useSyncExternalStore(subscribe, current, () => serializeAppearance(initial)));
}

/** Applique l'apparence tout de suite et la garde un an dans un cookie. */
export function setAppearance(appearance: Appearance) {
  const root = document.documentElement;
  const value = serializeAppearance(appearance);
  root.dataset.gnAppearance = value;
  root.dataset.gnMode = appearance.mode;
  for (const [name, color] of Object.entries(appearanceVariables(appearance))) root.style.setProperty(name, color);
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${APPEARANCE_COOKIE}=${value}; Path=/; Max-Age=${APPEARANCE_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
  window.dispatchEvent(new Event(EVENT));
}
