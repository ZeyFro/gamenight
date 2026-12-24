"use client";

import Image, { getImageProps } from "next/image";
import { useState, type ReactNode } from "react";
import { initialsOf } from "@/components/auras/AuraPortrait";

/** Discord sert la même photo en image fixe sous l'extension `.png`. `null` : photo déjà fixe, ou pas un avatar Discord. */
export function stillAvatarUrl(src: string): string | null {
  return /^https:\/\/cdn\.discordapp\.com\/avatars\/\d+\/a_[0-9a-f]+\.gif$/i.test(src) ? src.replace(/gif$/i, "png") : null;
}

/**
 * Enveloppe d'une photo de joueur (`children` = l'image habituelle) : un avatar animé est figé si l'appareil demande de réduire les
 * animations, et `fallback` (les initiales) remplace une photo absente ou qui ne se charge pas.
 */
export function V6Photo({ src, size, fallback, children }: { src: string | null; size: number; fallback: ReactNode; children: ReactNode }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return fallback;
  const fail = () => setFailed(src);
  const still = stillAvatarUrl(src);
  return (
    <picture
      style={{ display: "contents" }}
      onErrorCapture={fail}
      // L'image peut avoir échoué avant que React n'écoute : l'état est relu à l'attache.
      ref={(node) => { const img = node?.querySelector("img"); if (img?.complete && img.currentSrc && img.naturalWidth === 0) fail(); }}
    >
      {/* `picture` sort de la mise en page : sans `none`, `source` y prendrait une place. */}
      {still && <source style={{ display: "none" }} media="(prefers-reduced-motion: reduce)" srcSet={getImageProps({ src: still, alt: "", width: size, height: size }).props.srcSet} />}
      {children}
    </picture>
  );
}

/** La photo d'`AuraPortrait` (prop `photo`), figée sur demande et remplacée par les initiales si elle manque ou échoue. */
export function V6PortraitPhoto({ src, name, size }: { src: string | null; name: string; size: number }) {
  return (
    <V6Photo src={src} size={size} fallback={<span className="aura-portrait-photo" style={{ fontSize: Math.round(size * 0.3) }}>{initialsOf(name)}</span>}>
      {src && <Image src={src} alt="" width={size} height={size} className="aura-portrait-photo" />}
    </V6Photo>
  );
}
