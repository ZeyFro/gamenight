import { CartesTabsBar } from "@/components/cartes/CartesTabsBar";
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

/** Composant serveur : seules les pages ouvertes sont montrées, et rien s'il n'y en a qu'une. La mise en page est dans `CartesTabsBar`. */
export function CartesTabs({ active }: { active: string }) {
  const tabs = TABS.filter((tab) => tab.open?.() ?? true).map(({ href, label }) => ({ href, label }));
  if (tabs.length < 2) return null;
  return <CartesTabsBar tabs={tabs} active={active} />;
}
