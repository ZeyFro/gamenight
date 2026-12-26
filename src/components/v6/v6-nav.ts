import { BagIcon, CalendarIcon, CardsIcon, HomeIcon, LibraryIcon, TargetIcon, TowerIcon, TrophyIcon, UserIcon, UsersIcon } from "@/components/icons";
import { NAV_LINKS, SECTION_TABS, pathMatches, plusLinks } from "@/components/nav-links";

/** Ce que les interrupteurs ouvrent, lu côté serveur : une page fermée n'a pas d'entrée. */
export interface V6Features { tower: boolean; cards: boolean; missions: boolean; pass: boolean; notifications: boolean; recap: boolean; factions: boolean; miniGames: boolean; ideas: boolean; boosters?: boolean }
export interface V6Link {
  href: string;
  label: string;
  icon: typeof HomeIcon;
  requires?: keyof V6Features;
  /** La page dont celle-ci est un onglet : tant qu'elle est allumée, pas d'entrée à part. */
  tabOf?: keyof V6Features;
  /** Onglets rangés sous cette entrée et absents de `NAV_LINKS` : ils la gardent allumée. */
  tabs?: string[];
}

const PLAY: V6Link[] = [
  { href: "/", label: "Accueil", icon: HomeIcon },
  { href: "/sessions", label: "Soirées", icon: CalendarIcon },
  { href: "/bibliotheque", label: "Jeux", icon: LibraryIcon, tabs: ["/tierlist", "/mini-jeux"] },
  { href: "/tower", label: "The Tower", icon: TowerIcon, requires: "tower", tabs: ["/factions"] },
  { href: "/factions", label: "Factions", icon: UsersIcon, requires: "factions", tabOf: "tower" },
];
const MINE: V6Link[] = [
  { href: "/cartes", label: "Cartes", icon: CardsIcon, requires: "cards" },
  { href: "/missions", label: "Missions", icon: TargetIcon, requires: "missions", tabs: ["/pass"] },
  { href: "/pass", label: "Pass de saison", icon: TrophyIcon, requires: "pass", tabOf: "missions" },
  { href: "/profil/boutique", label: "Boutique", icon: BagIcon },
  { href: "/profil", label: "Profil", icon: UserIcon, tabs: ["/bilan"] },
];
/** Barre du téléphone, suivie du bouton « Plus ». Cartes éteintes : il reste Accueil, Soirées, Profil et Plus. */
const MOBILE = ["/", "/sessions", "/cartes", "/profil"];

export function v6Nav(features: V6Features) {
  const open = (link: V6Link) => (!link.requires || features[link.requires]) && !(link.tabOf && features[link.tabOf]);
  const play = PLAY.filter(open);
  const mine = MINE.filter(open);
  return {
    play,
    mine,
    mobile: [...play, ...mine].filter(({ href }) => MOBILE.includes(href)),
    /** Entrées principales absentes de la barre du téléphone : « Plus » les reprend. */
    mobileMore: [...play, ...mine].filter(({ href }) => !MOBILE.includes(href)),
  };
}

/** L'entrée allumée : le plus long préfixe gagne, onglets compris. Les anciennes routes (`/calendrier`, `/potes`…) gardent leur section. */
export function v6Current(pathname: string, features: V6Features): string | undefined {
  const { play, mine } = v6Nav(features);
  return [...play, ...mine]
    .flatMap(({ href, tabs = [] }) => [...(NAV_LINKS.find((link) => link.href === href)?.match ?? [href]), ...tabs].map((route) => ({ href, route })))
    .filter(({ route }) => pathMatches(pathname, route))
    .sort((a, b) => b.route.length - a.route.length)[0]?.href;
}

/** « Plus » du téléphone est la page courante : soit une de ses entrées principales, soit une page sans section (Guide, Soutiens…). */
export function v6PlusActive(pathname: string, features: V6Features): boolean {
  const active = v6Current(pathname, features);
  if (active) return v6Nav(features).mobileMore.some(({ href }) => href === active);
  return v6More(features).some(({ links }) => links.some(({ href }) => pathMatches(pathname, href)));
}

/** Raccourcis de « Plus » : les onglets et pages sans entrée dans le menu, sans doublon. */
export function v6More(features: V6Features): { label: string; links: { href: string; label: string }[] }[] {
  const { play, mine } = v6Nav(features);
  const seen = new Set([...play, ...mine].map(({ href }) => href));
  const sections = SECTION_TABS.filter(({ id }) => id !== "tower" || features.tower).map(({ label, tabs }) => ({ label, links: tabs.filter((tab) => !tab.requires || features[tab.requires]) as { href: string; label: string }[] }));
  return [
    // Les onglets « Jeux » ne sont pas dans `SECTION_TABS` (`LibraryTabs`).
    { label: "Jeux", links: features.miniGames ? [{ href: "/mini-jeux", label: "Mini-jeux" }] : [] },
    ...sections,
    { label: "Aide et réglages", links: [...plusLinks(features.boosters), ...(features.ideas ? [{ href: "/idees", label: "Boîte à idées" }] : []), { href: "/apparence", label: "Apparence" }] },
  ].map(({ label, links }) => ({ label, links: links.filter(({ href }) => !seen.has(href) && seen.add(href)).map(({ href, label }) => ({ href, label })) }))
    .filter(({ links }) => links.length > 0);
}
