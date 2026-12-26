"use client";

import { levelTierLabel } from "@/lib/level-tier-label";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Logo } from "@/components/Logo";
import { Avatar } from "@/components/ui/Avatar";
import { HomeIcon } from "@/components/icons";
import { featureLinks, plusLinks, pathMatches, visibleNavLinks, type NavFeatures } from "@/components/nav-links";
import { MotionToggle } from "@/components/app/MotionBackground";
import { LinkPending } from "@/components/ui/LinkPending";
import { WhatsNewBadge } from "@/components/app/WhatsNewBadge";

type SidebarLink = { href: string; label: string; icon: typeof HomeIcon; match?: readonly string[] };
type SidebarGroup = { label: string; links: ReadonlyArray<SidebarLink> };

// Même source que la barre basse mobile (nav-links.tsx) : cinq entrées puis « Plus ».
// « The Tower » n'entre que derrière `NAV_TOWER_ENABLED` (V3-15, prop `towerLink`) :
// éteint, les groupes sont exactement `SIDEBAR_GROUPS`.
export const SIDEBAR_GROUPS: ReadonlyArray<SidebarGroup> = [
  { label: "Menu", links: visibleNavLinks(false) },
  { label: "Plus", links: plusLinks() },
];

export function sidebarGroups(towerLink = false, features: NavFeatures = {}): ReadonlyArray<SidebarGroup> {
  const extras = featureLinks(features);
  if (!towerLink && extras.length === 0 && !features.boosters) return SIDEBAR_GROUPS;
  return [
    { label: "Menu", links: visibleNavLinks(towerLink) },
    ...(extras.length > 0 ? [{ label: "Mon univers", links: extras }] : []),
    { label: "Plus", links: plusLinks(features.boosters) },
  ];
}

// Le lien le plus précis gagne : « Réglages » ne laisse pas « Moi » actif sur
// /profil/parametres. Une entrée regroupe plusieurs routes (`match`).
export function activeSidebarHref(pathname: string, groups: ReturnType<typeof sidebarGroups> = SIDEBAR_GROUPS): string | undefined {
  const candidates = groups.flatMap((group) => [...group.links]).flatMap((link) => {
    const routes = link.match ?? [link.href];
    return routes.filter((route) => pathMatches(pathname, route)).map((route) => ({ href: link.href, length: route === "/" ? 0 : route.length }));
  });
  const best = candidates.sort((a, b) => b.length - a.length)[0];
  // Une page de « Plus » (ex. /tournois) reste rattachée à sa section quand les deux la contiennent : le plus long préfixe gagne, à égalité la section (listée avant).
  return best?.href;
}

interface SidebarUser { name: string; avatar: string | null; level: number; xp: number }

export function Sidebar({ user, towerLink = false, features = {}, whatsNewLatestAt = null }: { user: SidebarUser; towerLink?: boolean; features?: NavFeatures; whatsNewLatestAt?: string | null }) {
  const groups = sidebarGroups(towerLink, features);
  const active = activeSidebarHref(usePathname(), groups);
  function content(mobile: boolean) {
    const link = (href: string, children: React.ReactNode, className: string, current = false) => {
      const element = <Link href={href} className={className} aria-current={current ? "page" : undefined}>{children}</Link>;
      return mobile ? <Dialog.Close asChild>{element}</Dialog.Close> : element;
    };
    return <>
      {link("/", <Logo className="text-xl" moon={features.newDesign} />, "gn-sidebar-brand")}
      <div className="gn-sidebar-scroll">
        <nav aria-label={mobile ? "Navigation mobile" : "Navigation principale"}>
          {groups.map((group) => <div className="gn-nav-group" key={group.label}>
            <p className="gn-eyebrow">{group.label}</p>
            {group.links.map(({ href, label, icon: Icon }) => <div key={href} className="relative">
              {link(href, <><Icon className="h-5 w-5 shrink-0" /><span>{label}</span><LinkPending /></>, "gn-nav-link", active === href)}
              {href === "/" && <WhatsNewBadge latestAt={whatsNewLatestAt} />}
            </div>)}
          </div>)}
        </nav>
        <div className="gn-sidebar-help">
          {link("/guide", <>↗ Le guide GameNight</>, "gn-nav-link")}
          <MotionToggle />
        </div>
      </div>
      {link("/profil", <><span aria-hidden="true"><Avatar src={user.avatar} alt={user.name} size={38} /></span><span className="min-w-0"><b className="block truncate">{user.name}</b><small className="text-muted">{levelTierLabel(user.level)} · {user.xp.toLocaleString("fr-FR")} XP</small></span></>, "gn-sidebar-profile")}
    </>;
  }
  return <>
    <aside className="gn-sidebar hidden lg:flex">{content(false)}</aside>
    <Dialog.Root>
      <Dialog.Trigger asChild><button type="button" className="gn-menu-button lg:hidden" aria-label="Ouvrir le menu">☰</button></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm" />
        <Dialog.Content className="gn-sidebar gn-mobile-sidebar">
          <Dialog.Title className="sr-only">Navigation GameNight</Dialog.Title>
          <Dialog.Description className="sr-only">Choisis une page de ton serveur.</Dialog.Description>
          <Dialog.Close className="gn-drawer-close" aria-label="Fermer le menu">×</Dialog.Close>
          {content(true)}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
