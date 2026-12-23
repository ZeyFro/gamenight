import type { ReactNode } from "react";
import { CartesTabs } from "@/components/cartes/CartesTabs";

/** Cadre commun des pages « cartes » V6 : titre, onglets, contenu. */
export function V6CardsPage({ title, active, children }: { title: string; active: string; children: ReactNode }) {
  return (
    <div className="v6-page">
      <header className="v6-title"><h1>{title}</h1></header>
      <CartesTabs active={active} />
      {children}
    </div>
  );
}
