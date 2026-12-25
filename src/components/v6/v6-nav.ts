import { BagIcon, CalendarIcon, CardsIcon, ChartIcon, DiceIcon, HomeIcon, LibraryIcon, SparkIcon, TargetIcon, TowerIcon, TrophyIcon, UserIcon, UsersIcon } from "@/components/icons";
import { NAV_LINKS, PLUS_LINKS, SECTION_TABS, pathMatches } from "@/components/nav-links";

/** Ce que les interrupteurs ouvrent, lu côté serveur : une page fermée n'a pas d'entrée. */
export interface V6Features { tower: boolean; cards: boolean; missions: boolean; pass: boolean; notifications: boolean; ideas: boolean; recap: boolean; factions: boolean; assistant: boolean; miniGames: boolean }
export interface V6Link { href: string; label: string; icon: typeof HomeIcon; requires?: keyof V6Features }

const PLAY: V6Link[] = [{ href: "/", label: "Accueil", icon: HomeIcon }, { href: "/sessions", label: "Soirées", icon: CalendarIcon }, { href: "/bibliotheque", label: "Jeux", icon: LibraryIcon }, { href: "/tower", label: "The Tower", icon: TowerIcon, requires: "tower" }, { href: "/factions", label: "Factions", icon: UsersIcon, requires: "factions" }, { href: "/mini-jeux", label: "Mini-jeux", icon: DiceIcon, requires: "miniGames" }, { href: "/assistant", label: "Assistant", icon: SparkIcon, requires: "assistant" }];
const MINE: V6Link[] = [{ href: "/cartes", label: "Cartes", icon: CardsIcon, requires: "cards" }, { href: "/missions", label: "Missions", icon: TargetIcon, requires: "missions" }, { href: "/pass", label: "Pass de saison", icon: TrophyIcon, requires: "pass" }, { href: "/bilan", label: "Bilan", icon: ChartIcon, requires: "recap" }, { href: "/profil/boutique", label: "Boutique", icon: BagIcon }, { href: "/profil", label: "Profil", icon: UserIcon }];
/** Barre du téléphone, suivie du bouton « Plus ». Cartes éteintes : il reste Accueil, Soirées, Profil et Plus. */
const MOBILE = ["/", "/sessions", "/cartes", "/profil"];

export function v6Nav(features: V6Features) {
  const open = (link: V6Link) => !link.requires || features[link.requires];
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

/** Une entrée par page, le plus long préfixe gagne. Les anciennes routes (`/calendrier`, `/potes`…) gardent leur section. */
export function v6Current(pathname: string): string | undefined {
  return [...PLAY, ...MINE]
    .flatMap(({ href }) => (NAV_LINKS.find((link) => link.href === href)?.match ?? [href]).map((route) => ({ href, route })))
    .filter(({ route }) => pathMatches(pathname, route))
    .sort((a, b) => b.route.length - a.route.length)[0]?.href;
}

/** « Plus » du téléphone est la page courante : soit une de ses entrées principales, soit une page sans section (Guide, Soutiens…). */
export function v6PlusActive(pathname: string, features: V6Features): boolean {
  const active = v6Current(pathname);
  if (active) return v6Nav(features).mobileMore.some(({ href }) => href === active);
  return v6More(features).some(({ links }) => links.some(({ href }) => pathMatches(pathname, href)));
}

/** Menu « Plus » : toutes les pages de la navigation actuelle qui n'ont pas d'entrée dans la maquette, sans doublon. */
export function v6More(features: V6Features): { label: string; links: { href: string; label: string }[] }[] {
  const seen = new Set([...PLAY, ...MINE].map(({ href }) => href));
  return [
    ...SECTION_TABS.filter(({ id }) => id !== "tower" || features.tower).map(({ label, tabs }) => ({ label, links: tabs.filter((tab) => !tab.requires || features[tab.requires]) })),
    { label: "Aide et réglages", links: [...PLUS_LINKS, ...(features.ideas ? [{ href: "/idees", label: "Boîte à idées" }] : []), { href: "/apparence", label: "Apparence" }] },
  ].map(({ label, links }) => ({ label, links: links.filter(({ href }) => !seen.has(href) && seen.add(href)).map(({ href, label }) => ({ href, label })) }));
}
