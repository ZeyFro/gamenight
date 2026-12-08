"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { TabLink } from "@/components/ui/TabLink";
import { sectionTabsFor } from "@/components/nav-links";

/**
 * Onglets des sections de la navigation (Soirées, Tower, Moi). Monté une seule
 * fois par le layout racine : les pages gardent leur adresse, seule la barre
 * d'onglets s'ajoute au-dessus sur la page d'un onglet.
 */
export function SectionTabs({ notifications, tower }: { notifications: boolean; tower: boolean }) {
  const pathname = usePathname();
  const bar = useRef<HTMLElement>(null);
  const section = sectionTabsFor(pathname, { notifications, tower });
  useEffect(() => {
    bar.current?.querySelector("[aria-current=page]")?.scrollIntoView?.({ inline: "center", block: "nearest" });
  }, [pathname]);
  if (!section) return null;
  return (
    <nav ref={bar} aria-label={`Onglets : ${section.label}`} className="gn-scroll-x mx-auto flex w-full max-w-6xl gap-3 border-b border-border px-4 sm:gap-4 sm:px-6">
      {section.tabs.map(({ href, label }) => (
        <TabLink key={href} href={href} active={section.active === href} layoutId={`section-tabs-${section.id}`} className="snap-start">
          {label}
        </TabLink>
      ))}
    </nav>
  );
}
