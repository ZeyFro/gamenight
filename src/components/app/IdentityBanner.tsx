"use client";

import { useState } from "react";
import { isKnownNonImageBannerUrl } from "@/lib/banner-url";

/**
 * Bannière importée par le joueur ; sans bannière, ou si elle ne se charge pas, la Tour reste visible derrière.
 * `still` (V6) : image montrée à la place si l'appareil demande de réduire les animations. `null` : aucune, donc une source
 * vide, qui échoue et laisse le même repli plutôt qu'un GIF animé. Absent : pas de version fixe, comme avant la V6.
 */
export function IdentityBanner({ url, still }: { url: string | null; still?: string | null }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!url || failedUrl === url || isKnownNonImageBannerUrl(url)) return null;
  const image = (
    // eslint-disable-next-line @next/next/no-img-element -- adresse libre du joueur, comme BannerImage.
    <img
      src={url}
      alt=""
      referrerPolicy="no-referrer"
      className="gn-identity-banner"
      ref={(image) => { if (image?.complete && image.naturalWidth === 0) setFailedUrl(url); }}
      onError={() => setFailedUrl(url)}
    />
  );
  return still === undefined ? image : <picture style={{ display: "contents" }}><source style={{ display: "none" }} media="(prefers-reduced-motion: reduce)" srcSet={still ?? "data:,"} />{image}</picture>;
}
