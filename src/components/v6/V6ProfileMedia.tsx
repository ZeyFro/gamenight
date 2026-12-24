"use client";

import { useState } from "react";
import { Cover } from "./V6Home";

/** Vraie jaquette ; les initiales seulement si elle manque ou ne se charge pas (y compris avant l'hydratation). */
export function GameCover({ name, src }: { name: string; src: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return <Cover name={name} src={null} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- même balise que `Cover`, avec repli.
    <img className="v6-cover" src={src} alt="" ref={(image) => { if (image?.complete && image.naturalWidth === 0) setFailed(src); }} onError={() => setFailed(src)} />
  );
}
