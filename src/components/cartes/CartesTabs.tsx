import { TabLink } from "@/components/ui/TabLink";
import { isCardExtrasActive, isCardTradesActive, isTcgUsagesActive } from "@/lib/tcg/config";
import { isV6Enabled } from "@/lib/v6";

/** Pages « cartes » existantes. `open` : condition d'ouverture (sans elle, toujours ouverte). Échanges et calendrier n'existent qu'en V6. */
const TABS = [
  { href: "/cartes", label: "Boosters" },
  { href: "/cartes/album", label: "Album", open: isTcgUsagesActive },
  { href: "/cartes/atelier", label: "Atelier" },
  { href: "/cartes/echanges", label: "Échanges", open: () => isCardTradesActive() && isV6Enabled() },
  { href: "/cartes/calendrier", label: "À venir", open: () => isCardExtrasActive() && isV6Enabled() },
];

/** Composant serveur : seules les pages ouvertes sont montrées, et rien s'il n'y en a qu'une. */
export function CartesTabs({ active }: { active: string }) {
  const tabs = TABS.filter((tab) => tab.open?.() ?? true);
  if (tabs.length < 2) return null;
  return (
    <nav aria-label="Pages des cartes" className="gn-scroll-x flex gap-3 border-b border-border">
      {tabs.map(({ href, label }) => <TabLink key={href} href={href} active={active === href} layoutId="cartes-tabs">{label}</TabLink>)}
    </nav>
  );
}
