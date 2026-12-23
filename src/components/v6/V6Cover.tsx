"use client";

import { useState } from "react";

/** Jaquette officielle ; sans image, ou si elle ne se charge pas, une vignette aux initiales. */
export function Cover({ name, src }: { name: string; src: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (src && failed !== src) {
    const fail = () => setFailed(src);
    // L'image peut avoir échoué avant que React n'écoute `onError` : l'état est relu à l'attache.
    // eslint-disable-next-line @next/next/no-img-element -- jaquette Steam, hôte externe déjà autorisé ailleurs.
    return <img className="v6-cover" src={src} alt="" onError={fail} ref={(img) => { if (img?.complete && img.naturalWidth === 0) fail(); }} />;
  }
  const hue = [...name].reduce((sum, c) => sum + c.charCodeAt(0) * 7, 0) % 360;
  return <span className="v6-cover" aria-hidden="true" style={{ background: `linear-gradient(145deg, hsl(${hue} 60% 46%), hsl(${(hue + 50) % 360} 65% 20%))` }}>{name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>;
}
