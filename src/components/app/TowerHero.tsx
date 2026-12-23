import type { ReactNode } from "react";

/** Grande image d'accueil de la V5.2, teintée par la couleur du joueur (`.gn-hero` dans v5.css). */
export function TowerHero({ kicker, title, children }: { kicker: string; title: string; children?: ReactNode }) {
  return (
    <header className="gn-hero">
      <p className="gn-kicker">{kicker}</p>
      <h1>{title}</h1>
      {children}
    </header>
  );
}
