"use client";

import type { Appearance } from "@/lib/appearance";
import { setAppearance, useAppearance } from "@/lib/appearance-client";

/** Bascule clair / sombre de l'en-tête V5.2. */
export function ModeToggle({ initial }: { initial: Appearance }) {
  const appearance = useAppearance(initial);
  const dark = appearance.mode === "dark";
  return (
    <button
      type="button"
      className="gn-chip-button"
      aria-label={dark ? "Mode sombre, passer en clair" : "Mode clair, passer en sombre"}
      onClick={() => setAppearance({ ...appearance, mode: dark ? "light" : "dark" })}
    >
      <span aria-hidden="true">{dark ? "☾" : "☀"}</span> {dark ? "Sombre" : "Clair"}
    </button>
  );
}
