import {
  BagIcon,
  CalendarIcon,
  CardsIcon,
  HomeIcon,
  LibraryIcon,
  MoreIcon,
  SlidersIcon,
  TargetIcon,
  TowerIcon,
  TrophyIcon,
  UserIcon,
  UsersIcon,
} from "@/components/icons";

/**
 * Navigation principale : une seule source pour la barre basse mobile, le
 * tiroir `Sidebar` et les onglets de section, afin qu'ils ne divergent plus.
 *
 * Cinq entrées : Ce soir · Soirées · Jeux · Tower · Moi, plus un menu « Plus ».
 * Chaque entrée regroupe plusieurs routes (`match`) : les anciennes adresses
 * (`/calendrier`, `/roulette`, `/tournois`, `/potes`, `/equipes`, `/saisons`…)
 * restent valides et activent simplement l'entrée qui les contient. Les
 * onglets de section (`SECTION_TABS`) relient ces routes entre elles.
 *
 * - `shortLabel` n'existe que pour la barre basse : le libellé complet reste la
 *   référence. Le nom accessible du lien contient toujours le texte visible.
 * - `requires: "tower"` : « Tower » n'apparaît que derrière `NAV_TOWER_ENABLED`
 *   (V3-15, lu côté serveur et transmis par `towerLink`) ; éteint, il reste
 *   quatre entrées plus « Plus ».
 * - « À vérifier » et « Jeux gratuits » ne sont plus dans le menu : leurs pages
 *   restent joignables par leur adresse.
 */
export interface NavLink {
  href: string;
  label: string;
  shortLabel: string;
  icon: typeof HomeIcon;
  /** Routes qui activent l'entrée : le préfixe `/` est une égalité stricte. */
  match: readonly string[];
  requires?: "tower";
}

export const NAV_LINKS: readonly NavLink[] = [
  { href: "/", label: "Ce soir", shortLabel: "Ce soir", icon: HomeIcon, match: ["/", "/ce-soir"] },
  { href: "/sessions", label: "Soirées", shortLabel: "Soirées", icon: CalendarIcon, match: ["/sessions", "/calendrier", "/roulette", "/tournois"] },
  { href: "/bibliotheque", label: "Jeux", shortLabel: "Jeux", icon: LibraryIcon, match: ["/bibliotheque", "/wishlist"] },
  { href: "/tower", label: "Tower", shortLabel: "Tower", icon: TowerIcon, match: ["/tower", "/classement", "/saisons", "/ascension"], requires: "tower" },
  { href: "/profil", label: "Moi", shortLabel: "Moi", icon: UserIcon, match: ["/profil", "/potes", "/equipes", "/notifications"] },
];

/** Menu « Plus » : ce qui ne tient pas dans les cinq entrées. */
export const PLUS_LINKS: readonly { href: string; label: string; icon: typeof HomeIcon }[] = [
  { href: "/bien-demarrer", label: "Bien démarrer", icon: LibraryIcon },
  { href: "/guide", label: "Guide", icon: LibraryIcon },
  { href: "/soutiens", label: "Soutiens", icon: UsersIcon },
  { href: "/tournois", label: "Tournois", icon: TrophyIcon },
  { href: "/tierlist", label: "Classement des jeux", icon: TrophyIcon },
  { href: "/profil/parametres", label: "Réglages", icon: UserIcon },
];

/** Liens qui dépendent d'un interrupteur, lus côté serveur. Tout éteint = aucun lien ajouté. */
export interface NavFeatures { cards?: boolean; missions?: boolean; newDesign?: boolean; boosters?: boolean }

/** Menu « Plus » affiché : « Soutiens » seulement si sa page est ouverte (`DISCORD_BOOSTERS_ENABLED`, #1199). */
export function plusLinks(boosters?: boolean) {
  return boosters ? PLUS_LINKS : PLUS_LINKS.filter(({ href }) => href !== "/soutiens");
}

/** Cartes et Missions suivent leur propre interrupteur ; Boutique et Apparence arrivent avec le nouveau design. */
export function featureLinks({ cards, missions, newDesign }: NavFeatures): { href: string; label: string; icon: typeof HomeIcon }[] {
  return [
    ...(cards ? [{ href: "/cartes", label: "Cartes", icon: CardsIcon }] : []),
    ...(missions ? [{ href: "/missions", label: "Missions", icon: TargetIcon }] : []),
    ...(newDesign ? [{ href: "/profil/boutique", label: "Boutique", icon: BagIcon }, { href: "/apparence", label: "Apparence", icon: SlidersIcon }] : []),
  ];
}

export const PLUS_ICON = MoreIcon;

export function pathMatches(pathname: string, route: string): boolean {
  return route === "/" ? pathname === "/" : pathname === route || pathname.startsWith(`${route}/`);
}

export function isNavLinkActive(pathname: string, link: Pick<NavLink, "match">): boolean {
  return link.match.some((route) => pathMatches(pathname, route));
}

/** Entrées affichées selon l'interrupteur Tower. */
export function visibleNavLinks(towerLink: boolean): readonly NavLink[] {
  return NAV_LINKS.filter((link) => link.requires !== "tower" || towerLink);
}

export interface SectionTab {
  href: string;
  label: string;
  /** Onglet affiché seulement quand son interrupteur est allumé. */
  requires?: "notifications" | "factions" | "missions" | "pass" | "recap";
}

/** Interrupteurs qui ajoutent des onglets. Sans valeur (ancien menu) : aucun onglet de plus. */
export type TabFlags = { notifications: boolean; tower: boolean } & Partial<Record<"factions" | "missions" | "pass" | "recap", boolean>>;

/**
 * Onglets des sections qui regroupent plusieurs pages. Affichés seulement sur
 * la page même d'un onglet (pas sur les pages de détail). « Jeux » garde ses
 * onglets dédiés (`LibraryTabs`).
 */
export const SECTION_TABS: readonly { id: string; label: string; tabs: readonly SectionTab[] }[] = [
  { id: "soirees", label: "Soirées", tabs: [
    { href: "/sessions", label: "Soirées" },
    { href: "/calendrier", label: "Calendrier" },
    { href: "/roulette", label: "Roulette" },
    { href: "/tournois", label: "Tournois" },
  ] },
  { id: "tower", label: "The Tower", tabs: [
    { href: "/tower", label: "Défis" },
    { href: "/classement", label: "Classement" },
    { href: "/saisons", label: "Saisons" },
    { href: "/ascension", label: "Ascension" },
    { href: "/factions", label: "Factions", requires: "factions" },
  ] },
  { id: "missions", label: "Missions", tabs: [
    { href: "/missions", label: "Missions", requires: "missions" },
    { href: "/pass", label: "Pass de saison", requires: "pass" },
  ] },
  { id: "moi", label: "Moi", tabs: [
    { href: "/profil", label: "Profil" },
    { href: "/potes", label: "Potes" },
    { href: "/equipes", label: "Familles" },
    { href: "/notifications", label: "Notifications", requires: "notifications" },
    { href: "/bilan", label: "Bilan", requires: "recap" },
  ] },
];

/** Section dont un onglet est exactement la page courante (sinon aucune barre). */
export function sectionTabsFor(pathname: string, flags: TabFlags) {
  const trimmed = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  // `/bilan/2026` est le même onglet que `/bilan`.
  const path = /^\/bilan\/\d{4}$/.test(trimmed) ? "/bilan" : trimmed;
  const section = SECTION_TABS.find(({ tabs }) => tabs.some(({ href }) => href === path));
  if (!section) return null;
  // Sans l'interrupteur Tower, la section Tower n'est pas annoncée : ses pages restent directes.
  if (section.id === "tower" && !flags.tower) return null;
  const tabs = section.tabs.filter((tab) => !tab.requires || flags[tab.requires]);
  // Un onglet éteint, ou resté seul (sa page est alors une entrée du menu) : pas de barre.
  if (tabs.length < 2 || !tabs.some(({ href }) => href === path)) return null;
  return { ...section, tabs, active: path };
}
