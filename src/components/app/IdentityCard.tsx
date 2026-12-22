import type { ReactNode } from "react";
import { IdentityBanner } from "@/components/app/IdentityBanner";
import { ProfileCosmeticsRoot, StyledName } from "@/components/ProfileCosmetics";
import { Avatar } from "@/components/ui/Avatar";
import type { OwnIdentity } from "@/lib/home-v5";
import { levelTierLabel } from "@/lib/level-tier-label";

const RING = 2 * Math.PI * 46;

/** Photo ronde entourée du cercle d'XP. */
function Portrait({ name, avatar, fraction }: { name: string; avatar: string | null; fraction: number }) {
  return (
    <div className="gn-portrait">
      <Avatar src={avatar} alt={name} size={104} className="text-2xl!" />
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="46" />
        <circle cx="50" cy="50" r="46" className="gn-portrait-xp" strokeDasharray={`${RING * fraction} ${RING}`} transform="rotate(-90 50 50)" />
      </svg>
    </div>
  );
}

/** Carte d'identité de la V5.2 : bannière, photo, cercle d'XP, pseudo, titre et niveau. Elle reste sombre dans les deux modes. */
export function IdentityCard({ identity, children }: { identity: OwnIdentity; children?: ReactNode }) {
  const { name, avatar, bannerUrl, presentation, title, level, xp } = identity;
  return (
    <div className="gn-identity">
      <IdentityBanner url={bannerUrl} />
      <Portrait name={name} avatar={avatar} fraction={xp.fraction} />
      <ProfileCosmeticsRoot view={presentation ? { ...presentation, cardTheme: null } : null}>
        <p className="gn-identity-name"><StyledName name={name} view={presentation} /></p>
      </ProfileCosmeticsRoot>
      <p className="text-sm">{title}</p>
      <p className="text-sm">{levelTierLabel(level)}</p>
      <p className="text-xs">{xp.earned.toLocaleString("fr-FR")} / {xp.needed.toLocaleString("fr-FR")} XP · {Math.floor(xp.fraction * 100)} %</p>
      {children}
    </div>
  );
}
