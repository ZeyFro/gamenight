"use client";

import { useState } from "react";
import { APP_STYLE_COOKIE, PACKS, VICTORIES, XP_SKINS, appStyleAttributes, serializeAppStyle, type AppStyle } from "@/lib/app-style";
import { APPEARANCE_COOKIE_MAX_AGE, parseAppearance } from "@/lib/appearance";
import { setAppearance } from "@/lib/appearance-client";
import { playVictory } from "@/lib/victory";

/** Applique le choix tout de suite et le garde un an dans un cookie. */
function save(style: AppStyle) {
  for (const [name, value] of Object.entries(appStyleAttributes(style))) document.documentElement.setAttribute(name, value);
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${APP_STYLE_COOKIE}=${serializeAppStyle(style)}; Path=/; Max-Age=${APPEARANCE_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
}

function Choices<T extends string>({ label, items, value, onPick }: { label: string; items: readonly { id: T; label: string }[]; value: T; onPick: (id: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {items.map((item) => (
        <button key={item.id} type="button" className="gn-chip-button" aria-pressed={value === item.id} onClick={() => onPick(item.id)}>{item.label}</button>
      ))}
    </div>
  );
}

/** `xpBar` : les skins ne s'affichent que là où il y a une barre à habiller (profil V6). */
export function AppStyleForm({ initial, soundEnabled, xpBar }: { initial: AppStyle; soundEnabled: boolean; xpBar: boolean }) {
  const [style, setStyle] = useState(initial);
  const [status, setStatus] = useState("");

  function update(change: Partial<AppStyle>) {
    const next = { ...style, ...change };
    setStyle(next);
    save(next);
    setStatus("");
  }

  /** Un pack apporte sa couleur ; la couleur libre reste modifiable ensuite. */
  function pickPack(id: AppStyle["pack"]) {
    if (id === style.pack) return;
    update({ pack: id });
    // « Classique » n'a pas de couleur à lui : la couleur libre reste.
    if (id === "classique") return;
    const current = parseAppearance(document.documentElement.dataset.gnAppearance);
    setAppearance({ ...current, color: PACKS.find((pack) => pack.id === id)!.color });
  }

  function tryVictory() {
    const played = playVictory(style.victory);
    setStatus(style.victory === "aucune" ? "Aucune animation : rien à montrer." : played ? "" : "Les animations sont réduites sur cet appareil : rien ne bouge.");
    if (soundEnabled) {
      const audio = new Audio("/sounds/success.wav");
      audio.volume = 0.5;
      void audio.play().catch((error: unknown) => console.warn("[apparence] son refusé par le navigateur", error));
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h3 className="font-semibold">Pack de thème</h3>
        <Choices label="Pack de thème" items={PACKS} value={style.pack} onPick={pickPack} />
      </div>
      {xpBar && (
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          <h3 className="font-semibold">Barre d’XP</h3>
          <Choices label="Skin de la barre d’XP" items={XP_SKINS} value={style.xp} onPick={(xp) => update({ xp })} />
          <span className="gn-xp-preview" aria-hidden="true"><i /></span>
        </div>
      )}
      <div className="flex flex-col gap-2 border-t border-border pt-4">
        <h3 className="font-semibold">Animation de victoire</h3>
        <Choices label="Animation de victoire" items={VICTORIES} value={style.victory} onPick={(victory) => update({ victory })} />
        <div><button type="button" className="gn-chip-button" onClick={tryVictory}>Essayer</button></div>
        <p role="status" className={status ? "text-sm text-muted" : "sr-only"}>{status}</p>
      </div>
    </div>
  );
}
