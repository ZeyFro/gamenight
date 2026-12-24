"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TabLink } from "@/components/ui/TabLink";
import { PROFIL_ONGLETS, profilOngletForPath } from "@/lib/profil-onglets";

/**
 * Cinq onglets du profil : Aperçu, Défis, Jeux et rôles, Récompenses, Réglages. L'onglet actif vient du chemin
 * (`usePathname()`, comme `PoteTabs`) : les anciennes adresses (`/profil/parametres`, `/profil/badges`…) restent valides et
 * allument leur onglet. Les pages d'un même onglet sont proposées en seconde ligne (liens, tabulables au clavier ;
 * `aria-current="page"` sur la page ouverte). Cette barre est propre à la page profil, distincte de la barre de section « Moi ».
 */
export function ProfilTabs({ showCustomization = false, showAccount = false }: { showCustomization?: boolean; showAccount?: boolean }) {
  const pathname = usePathname();
  const bar = useRef<HTMLDivElement>(null);
  // Sur téléphone la barre défile : l'onglet de la page ouverte doit être visible sans geste.
  // Seule la barre défile, jamais la page : `scrollIntoView` faisait aussi descendre /profil et cachait la bannière sous l'en-tête.
  useEffect(() => {
    const tab = bar.current?.querySelector("[aria-current=page]");
    if (!bar.current || !tab) return;
    const [box, target] = [bar.current.getBoundingClientRect(), tab.getBoundingClientRect()];
    bar.current.scrollLeft += target.left + target.width / 2 - (box.left + box.width / 2);
  }, [pathname]);
  const activeId = profilOngletForPath(pathname);
  const active = PROFIL_ONGLETS.find((onglet) => onglet.id === activeId);
  const sousPages = (active?.sousPages ?? []).filter((page) => (page.flag === "customization" ? showCustomization : page.flag === "account" ? showAccount : true));

  return (
    <div className="flex flex-col gap-2">
      <nav aria-label="Onglets du profil">
        <div ref={bar} className="flex gap-1 overflow-x-auto border-b border-border sm:gap-4">
          {PROFIL_ONGLETS.map((onglet) => (
            <TabLink key={onglet.id} href={onglet.href} active={onglet.id === activeId} layoutId="profil-tabs-underline">
              {onglet.label}
            </TabLink>
          ))}
        </div>
      </nav>
      {sousPages.length > 1 && (
        <nav aria-label={`Pages de l’onglet ${active?.label}`}>
          <ul className="flex gap-2 overflow-x-auto pb-1">
            {sousPages.map((page) => {
              const current = pathname === page.href;
              return (
                <li key={page.href} className="shrink-0">
                  <Link
                    href={page.href}
                    aria-current={current ? "page" : undefined}
                    className={`gn-touch-target relative inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
                      current ? "border-accent bg-accent/10 text-foreground" : "border-border text-muted hover:text-foreground"
                    }`}
                  >
                    {page.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}
