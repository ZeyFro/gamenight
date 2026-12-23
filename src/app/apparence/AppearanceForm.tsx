"use client";

import type { Appearance } from "@/lib/appearance";
import { setAppearance, useAppearance } from "@/lib/appearance-client";

/** Ambiance et couleur : chaque choix s'applique et s'enregistre aussitôt. */
export function AppearanceForm({ initial, colors }: { initial: Appearance; colors: readonly { label: string; value: string }[] }) {
  const appearance = useAppearance(initial);
  return (
    <div className="flex flex-col gap-5">
      <div role="group" aria-label="Mode d’affichage" className="flex flex-wrap gap-2">
        {([["dark", "Sombre"], ["light", "Clair"]] as const).map(([mode, label]) => (
          <button key={mode} type="button" className="gn-chip-button" aria-pressed={appearance.mode === mode} onClick={() => setAppearance({ ...appearance, mode })}>{label}</button>
        ))}
      </div>
      <div role="group" aria-label="Couleur du site" className="flex flex-wrap gap-3 border-t border-border pt-5">
        {colors.map(({ label, value }) => (
          <button key={label} type="button" className="gn-swatch" aria-label={label} title={label} aria-pressed={appearance.color === value} style={{ background: value }} onClick={() => setAppearance({ ...appearance, color: value })} />
        ))}
      </div>
      <label className="flex min-h-11 flex-wrap items-center gap-3 text-sm">
        Couleur libre
        <input type="color" className="h-11 w-14 cursor-pointer rounded-lg border border-border bg-transparent" value={appearance.color} onChange={(event) => setAppearance({ ...appearance, color: event.target.value })} />
        <b>{appearance.color}</b>
      </label>
    </div>
  );
}
