"use client";

import "./v6-profil.css";
import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ProfilTabs } from "@/components/ProfilTabs";
import { Skeleton } from "@/components/ui/Skeleton";

interface V6ProfilFrameProps {
  name: string;
  rank: { name: string; colorClass: string };
  showCustomization: boolean;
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

/** Pages du profil dans le cadre V6. `/profil` est un écran complet (V6Profile) ; ses sous-pages gardent retour, nom, grade et onglets. */
export function V6ProfilFrame({ name, rank, showCustomization, showAccount, children }: V6ProfilFrameProps) {
  const pathname = usePathname();
  useEffect(() => scrollToAnchor(), [pathname]);
  if (pathname === "/profil") return children;
  return (
    <div className="v6-page">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/profil" className="v6-link">← Aperçu du profil</Link>
        <span className="text-sm font-semibold text-foreground">{name}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${rank.colorClass}`}>{rank.name}</span>
      </div>
      <ProfilTabs showCustomization={showCustomization} showAccount={showAccount} />
      {children}
    </div>
  );
}

/** Attente : la bannière n'est annoncée que sur `/profil`, les sous-pages n'en ont pas. */
export function V6ProfilLoading() {
  if (usePathname() !== "/profil") return <Skeleton className="h-64 w-full" />;
  return (
    <div className="v6-page">
      <Skeleton className="h-[290px] w-full" />
      <Skeleton className="h-14 w-72 max-w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
