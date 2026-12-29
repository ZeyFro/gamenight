import { TabLink } from "@/components/ui/TabLink";
import { SwipeTabs } from "@/components/SwipeTabs";

/** Barre d'onglets des cartes : toujours une seule ligne, défilable au doigt ; l'onglet ouvert est ramené à l'écran par `TabLink`. */
export function CartesTabsBar({ tabs, active }: { tabs: { href: string; label: string }[]; active: string }) {
  return (
    // `pb-px` : le soulignement de l'onglet dépasse d'un pixel et ferait sinon défiler la barre de haut en bas.
    <nav aria-label="Pages des cartes" data-swipe-tabs="cartes" className="gn-scroll-x flex gap-1 border-b border-border pb-px sm:gap-3">
      <SwipeTabs bar="cartes" hrefs={tabs.map(({ href }) => href)} activeIndex={tabs.findIndex(({ href }) => href === active)} />
      {tabs.map(({ href, label }) => <TabLink key={href} href={href} active={active === href} layoutId="cartes-tabs" className="whitespace-nowrap focus-visible:-outline-offset-2">{label}</TabLink>)}
    </nav>
  );
}
