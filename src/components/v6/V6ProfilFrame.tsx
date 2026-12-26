"use client";

import "./v6-profil.css";
import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ProfilTabs } from "@/components/ProfilTabs";
import { Skeleton } from "@/components/ui/Skeleton";

/** Écrans complets : ils portent leur propre `.v6-page`. */
const FULL_SCREENS: ReadonlySet<string> = new Set(["/profil", "/profil/boutique"]);

/** Titre principal des sous-pages qui n’en ont pas : lu par les lecteurs d’écran, l’onglet actif le montre déjà à l’écran. */
const TITLES: Record<string, string> = {
  "/profil/badges": "Mes badges",
  "/profil/parametres": "Réglages",
  "/profil/saisons": "Mes saisons",
  "/profil/historique": "Mon historique",
  "/profil/compte": "Mon compte et mes données",
  "/profil/lore": "Lore du groupe",
  "/profil/lore/devine-jeu": "Devine le jeu",
  "/profil/lore/sondages": "Sondages éclair",
  "/profil/jeux": "Jeux et rôles",
  "/profil/roles": "Mes rôles de jeu",
  "/profil/tierlist": "Mon classement de jeux",
  "/profil/superlatifs": "Mes récompenses",
  "/profil/defis": "Mes défis",
};

interface V6ProfilFrameProps {
  name: string;
  rank: { name: string; colorClass: string };
  showAccount: boolean;
  children: ReactNode;
}

/** `/profil/jeux#pc-config` : les onglets annulent le défilement du navigateur, et la page arrive après eux. On attend la cible, 5 s au plus. */
function scrollToAnchor() {
  const id = window.location.hash.slice(1);
  if (!id) return;
  const stop = () => { clearInterval(search); clearTimeout(limit); };
  const search = setInterval(() => {
    const target = document.getElementById(id);
    if (!target) return;
    stop();
    target.scrollIntoView({ behavior: "instant", block: "start" });
  }, 100);
  const limit = setTimeout(stop, 5000);
  return stop;
}

/** Pages du profil dans le cadre V6. Les sous-pages gardent retour, nom, grade et onglets, sans « Personnalisation » : elle est dans la boutique. */
export function V6ProfilFrame({ name, rank, showAccount, children }: V6ProfilFrameProps) {
  const pathname = usePathname();
  useEffect(() => scrollToAnchor(), [pathname]);
  if (FULL_SCREENS.has(pathname)) return children;
  return (
    <div className="v6-page">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/profil" className="v6-link">← Aperçu du profil</Link>
        <span className="text-sm font-semibold text-foreground">{name}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${rank.colorClass}`}>{rank.name}</span>
      </div>
      <ProfilTabs showAccount={showAccount} />
      {TITLES[pathname] && <h1 className="sr-only">{TITLES[pathname]}</h1>}
      {children}
    </div>
  );
}

/** Attente : un écran complet annonce sa page, une sous-page seulement son contenu. */
export function V6ProfilLoading() {
  if (!FULL_SCREENS.has(usePathname())) return <Skeleton className="h-64 w-full" />;
  return (
    <div className="v6-page">
      <Skeleton className="h-[290px] w-full" />
      <Skeleton className="h-14 w-72 max-w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
