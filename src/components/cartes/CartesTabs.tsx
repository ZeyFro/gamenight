import { TabLink } from "@/components/ui/TabLink";

/** Pages « cartes » EXISTANTES seulement : chaque PR ajoute la sienne ici (album, atelier). */
const TABS = [{ href: "/cartes", label: "Boosters" }];

/** Rien à afficher tant qu'il n'y a qu'une page. */
export function CartesTabs({ active }: { active: string }) {
  if (TABS.length < 2) return null;
  return (
    <nav aria-label="Pages des cartes" className="gn-scroll-x flex gap-3 border-b border-border">
      {TABS.map(({ href, label }) => <TabLink key={href} href={href} active={active === href} layoutId="cartes-tabs">{label}</TabLink>)}
    </nav>
  );
}
