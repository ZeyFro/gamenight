"use client";

import { useState, useSyncExternalStore } from "react";
import { Cover } from "./V6Home";

const REDUCED = "(prefers-reduced-motion: reduce)";
function subscribe(changed: () => void) {
  const media = matchMedia(REDUCED);
  media.addEventListener("change", changed);
  return () => media.removeEventListener("change", changed);
}

/** « Réduire les animations » : faux au rendu serveur, puis la vraie préférence, sans écart d'hydratation. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, () => matchMedia(REDUCED).matches, () => false);
}

/** Discord sert la même photo sans animation en `.png`. Toute autre adresse reste telle quelle. */
export function stillAvatar(url: string | null): string | null {
  return url && url.replace(/^(https:\/\/cdn\.discordapp\.com\/[^?#]+)\.gif(?=$|[?#])/, "$1.png");
}

/** Photo du portrait : `null` (donc les initiales) si elle ne se charge pas, y compris avant l'hydratation. À poser sur l'élément qui entoure l'image. */
export function usePortraitPhoto(src: string | null) {
  const [failed, setFailed] = useState<string | null>(null);
  const guard = {
    ref: (host: HTMLElement | null) => {
      const image = host?.querySelector("img");
      if (image?.complete && image.naturalWidth === 0) setFailed(src);
    },
    onErrorCapture: () => setFailed(src),
  };
  return { photo: failed === src ? null : src, guard };
}

/** Vraie jaquette ; les initiales seulement si elle manque ou ne se charge pas (y compris avant l'hydratation). */
export function GameCover({ name, src }: { name: string; src: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return <Cover name={name} src={null} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- même balise que `Cover`, avec repli.
    <img className="v6-cover" src={src} alt="" ref={(image) => { if (image?.complete && image.naturalWidth === 0) setFailed(src); }} onError={() => setFailed(src)} />
  );
}
