"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { TabLink } from "@/components/ui/TabLink";

const TABS = [
  { href: "/profil", label: "Aperçu" },
  { href: "/ascension", label: "Ascension" },
  { href: "/tower", label: "The Tower" },
  { href: "/tower/palmares", label: "Palmarès Tower" },
  { href: "/profil/historique", label: "Historique soirées" },
  { href: "/profil/superlatifs", label: "Récompenses gagnées" },
  { href: "/profil/lore", label: "Lore du groupe" },
  { href: "/profil/badges", label: "Badges" },
  { href: "/profil/boutique", label: "Boutique XP" },
  // Fix UX (après test prod PR 8/9) : pointait vers /tierlist (page
  // top-level), ce qui faisait sortir du profil au clic. Sous-route
  // dédiée maintenant, qui réutilise TierlistBoard tel quel (pas de
  // logique dupliquée) — /tierlist reste utilisable en parallèle depuis
  // LibraryTabs.
  { href: "/profil/tierlist", label: "Jeux classés" },
  // Sprint 4 (Saisons mensuelles) — résultats passés, saison par saison.
  { href: "/profil/saisons", label: "Saisons" },
  { href: "/profil/roles", label: "Mes rôles de jeu" },
  { href: "/profil/parametres", label: "Rappels perso" },
] as const;

/**
 * Onglets du profil rich (PR 8/9) — même pattern que `PoteTabs` (actif
 * déterminé par `usePathname()`, pas une prop explicite : un seul
 * composant sert toutes les sous-routes de `/profil` sans que chacune
 * ait à se souvenir de son propre nom d'onglet).
 */
export function ProfilTabs({ showCustomization = false }: { showCustomization?: boolean }) {
  const pathname = usePathname();
  const bar = useRef<HTMLDivElement>(null);
  // Sur téléphone la barre défile : l'onglet de la page ouverte doit être visible sans geste.
  useEffect(() => { bar.current?.querySelector("[aria-current=page]")?.scrollIntoView?.({ inline: "center", block: "nearest" }); }, [pathname]);
  const tabs = showCustomization
    ? [...TABS.slice(0, -1), { href: "/profil/personnalisation", label: "Personnalisation" }, TABS[TABS.length - 1]]
    : TABS;

  return (
    <div ref={bar} className="flex gap-4 overflow-x-auto border-b border-border">
      {tabs.map((tab) => (
        <TabLink key={tab.href} href={tab.href} active={pathname === tab.href} layoutId="profil-tabs-underline">
          {tab.label}
        </TabLink>
      ))}
    </div>
  );
}
