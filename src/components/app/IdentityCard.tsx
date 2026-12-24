import type { ReactNode } from "react";
import { AuraPortrait } from "@/components/auras/AuraPortrait";
import { IdentityBanner } from "@/components/app/IdentityBanner";
import { ProfileCosmeticsRoot, StyledName } from "@/components/ProfileCosmetics";
import { auraColor } from "@/lib/auras";
import type { Identity } from "@/lib/identity";
import { levelTierLabel } from "@/lib/level-tier-label";

/**
 * Carte d'identité de la V5.2 : bannière importée, aura derrière la photo, cercle d'XP, pseudo, titre et niveau.
 * Elle reste sombre dans les deux modes. `mini` : vignette de la boutique, sans niveau ni bannière. `photo` : voir `AuraPortrait`.
 */
export function IdentityCard({ identity, mini = false, photo, children }: { identity: Identity; mini?: boolean; photo?: ReactNode; children?: ReactNode }) {
  const { name, avatar, bannerUrl, presentation, title, color, level, xp } = identity;
  const frame = presentation?.frameFx?.id;
  const legacyFrame = frame && !auraColor(frame) ? frame : null;
  return (
    <ProfileCosmeticsRoot
      view={presentation && mini ? { ...presentation, entrance: null } : presentation}
      className={`gn-identity${mini ? " gn-identity-mini" : ""}${bannerUrl && !mini ? " gn-identity-own" : ""}`}
    >
      {!mini && !bannerUrl && presentation?.bannerFx && <div aria-hidden="true" className={`pc-banner pc-${presentation.bannerFx.id} gn-identity-banner`} />}
      {!mini && <IdentityBanner url={bannerUrl} still={identity.stillBannerUrl} />}
      <div className="gn-portrait" style={color && !auraColor(frame) ? { "--accent": color } as React.CSSProperties : undefined}>
        {legacyFrame && <span aria-hidden="true" className={`pc-frame pc-${legacyFrame}`} />}
        <AuraPortrait src={avatar} name={name} size={mini ? 56 : 96} auraId={frame} xpProgress={xp.fraction} photo={photo} reserveAura decorative />
      </div>
      <p className="gn-identity-name"><StyledName name={name} view={presentation} /></p>
      <p className={mini ? "text-xs" : "text-sm"}>{title}</p>
      {!mini && (
        <>
          <p className="text-sm">{levelTierLabel(level)}</p>
          <p className="text-xs">{xp.earned.toLocaleString("fr-FR")} / {xp.needed.toLocaleString("fr-FR")} XP · {Math.round(xp.fraction * 100)} %</p>
        </>
      )}
      {children}
    </ProfileCosmeticsRoot>
  );
}
