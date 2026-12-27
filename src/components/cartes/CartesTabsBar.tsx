"use client";

import { useEffect, useRef } from "react";
import { TabLink } from "@/components/ui/TabLink";

/** Barre d'onglets des cartes : toujours une seule ligne, défilable au doigt ; l'onglet ouvert est ramené à l'écran (comme `ProfilTabs`). */
export function CartesTabsBar({ tabs, active }: { tabs: { href: string; label: string }[]; active: string }) {
  const bar = useRef<HTMLElement>(null);
  // Seule la barre défile, jamais la page.
  useEffect(() => {
    const tab = bar.current?.querySelector("[aria-current=page]");
    if (!bar.current || !tab) return;
    const [box, target] = [bar.current.getBoundingClientRect(), tab.getBoundingClientRect()];
    bar.current.scrollLeft += target.left + target.width / 2 - (box.left + box.width / 2);
  }, [active]);
  return (
    // `pb-px` : le soulignement de l'onglet dépasse d'un pixel et ferait sinon défiler la barre de haut en bas.
    <nav ref={bar} aria-label="Pages des cartes" className="gn-scroll-x flex gap-1 border-b border-border pb-px sm:gap-3">
      {tabs.map(({ href, label }) => <TabLink key={href} href={href} active={active === href} layoutId="cartes-tabs" className="whitespace-nowrap focus-visible:-outline-offset-2">{label}</TabLink>)}
    </nav>
  );
}
