"use client";

import { useState } from "react";
import { isKnownNonImageBannerUrl } from "@/lib/banner-url";

/** Bannière importée par le joueur ; sans bannière, ou si elle ne se charge pas, la Tour reste visible derrière. */
export function IdentityBanner({ url }: { url: string | null }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!url || failedUrl === url || isKnownNonImageBannerUrl(url)) return null;
  return (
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
}
