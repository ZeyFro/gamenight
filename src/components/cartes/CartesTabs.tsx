import { TabLink } from "@/components/ui/TabLink";
import { isTcgUsagesActive } from "@/lib/tcg/config";

/** Pages « cartes » existantes. `usages` : ouverte seulement avec `TCG_USAGES_ENABLED`. */
const TABS = [
  { href: "/cartes", label: "Boosters" },
  { href: "/cartes/album", label: "Album", usages: true },
  { href: "/cartes/atelier", label: "Atelier" },
];

/** Composant serveur : seules les pages ouvertes sont montrées, et rien s'il n'y en a qu'une. */
export function CartesTabs({ active }: { active: string }) {
  const tabs = TABS.filter((tab) => !tab.usages || isTcgUsagesActive());
  if (tabs.length < 2) return null;
  return (
    <nav aria-label="Pages des cartes" className="gn-scroll-x flex gap-3 border-b border-border">
      {tabs.map(({ href, label }) => <TabLink key={href} href={href} active={active === href} layoutId="cartes-tabs">{label}</TabLink>)}
    </nav>
  );
}
