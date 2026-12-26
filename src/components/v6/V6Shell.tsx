"use client";

import type { ReactNode } from "react";
import "./v6-cadre.css";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SectionTabs } from "@/components/SectionTabs";
import { Logo } from "@/components/Logo";
import { SkyBackground } from "@/components/app/SkyBackground";
import { WhatsNewBadge } from "@/components/app/WhatsNewBadge";
import { Avatar } from "@/components/ui/Avatar";
import { LinkPending } from "@/components/ui/LinkPending";
import type { Appearance } from "@/lib/appearance";
import { levelTierLabel } from "@/lib/level-tier-label";
import type { Identity } from "@/lib/identity";
import { V6More } from "./V6More";
import { V6Photo } from "./V6Photo";
import { v6Current, v6Nav, v6PlusActive, type V6Features, type V6Link } from "./v6-nav";

export interface V6ShellProps {
  identity: Pick<Identity, "name" | "avatar" | "level">;
  /** XP à dépenser (`xpBalance`), jamais l'XP totale. */
  balance: number;
  missionsReady: boolean;
  features: V6Features;
  appearance: Appearance;
  whatsNewLatestAt: string | null;
  /** Choix du serveur, quand son interrupteur est allumé. */
  switcher?: ReactNode;
  /** Changer de serveur referme « Plus ». */
  communityId?: string | null;
  /** Boutons messages et notifications de l'app. */
  tools: ReactNode;
  footer?: ReactNode;
  /** Cible du lien d'évitement, quand il est allumé. */
  mainId?: string;
  children: ReactNode;
}

export function V6Shell({ identity, balance, missionsReady, features, appearance, whatsNewLatestAt, switcher, communityId, tools, footer, mainId, children }: V6ShellProps) {
  const pathname = usePathname();
  const active = v6Current(pathname, features);
  const { play, mine, mobile, mobileMore } = v6Nav(features);
  const badge = (href: string) => href === "/" && <WhatsNewBadge latestAt={whatsNewLatestAt} />;
  const link = ({ href, label, icon: Icon }: V6Link) => <Link key={href} href={href} className="gn-nav-link relative" aria-current={active === href ? "page" : undefined}><Icon className="h-5 w-5 shrink-0" /><span>{label}</span>{href === "/missions" && missionsReady && <i className="v6-dot"><span className="sr-only">Un coffre à ouvrir</span></i>}{badge(href)}<LinkPending /></Link>;
  return (
    <>
      <SkyBackground />
      <aside className="gn-sidebar v6-sidebar hidden lg:flex">
        <Link href="/" className="gn-sidebar-brand"><Logo moon /></Link>
        <nav aria-label="Navigation principale" className="v6-nav"><p className="gn-eyebrow">Jouer</p>{play.map(link)}<p className="gn-eyebrow">Mon univers</p>{mine.map(link)}</nav>
        <V6More features={features} appearance={appearance} className="gn-nav-link v6-more-side" />
        <Link href="/profil" className="v6-side-me"><V6Photo src={identity.avatar} size={36} fallback={<Avatar src={null} alt={identity.name} size={36} />}><Avatar src={identity.avatar} alt={identity.name} size={36} /></V6Photo><span><b>{identity.name}</b><small>{levelTierLabel(identity.level)}</small></span></Link>
      </aside>
      <header className="v6-topbar" data-long={balance >= 10_000 || undefined}>
        <Link href="/" className="v6-brand-mobile" aria-label="Accueil"><Logo moon /></Link>
        {switcher && <div className="v6-server">{switcher}</div>}
        <Link href="/profil/boutique" className="v6-xp-pill"><b>{balance.toLocaleString("fr-FR")}</b> XP</Link>
        {tools}
      </header>
      <main id={mainId} tabIndex={mainId ? -1 : undefined} className="v6-main flex flex-col focus:outline-none">
        {/* Les onglets « Moi » ne sont pas sur le profil de la maquette : ils n'y paraissent que pour mener au Bilan. */}
        {(pathname !== "/profil" || features.recap) && <SectionTabs {...features} />}
        {children}
      </main>
      {footer && <div className="v6-foot">{footer}</div>}
      <nav aria-label="Navigation principale" className="v6-bottom lg:hidden">{mobile.map(({ href, label, icon: Icon }) => <Link key={href} href={href} className="relative" aria-current={active === href ? "page" : undefined}><Icon className="h-5 w-5" /><span>{label}</span>{badge(href)}<LinkPending /></Link>)}
        <V6More key={communityId ?? "none"} features={features} appearance={appearance} className="relative" active={v6PlusActive(pathname, features)} main={mobileMore} current={active} missionsReady={missionsReady} switcher={switcher} />
      </nav>
    </>
  );
}
