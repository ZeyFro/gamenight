export interface MissionLink {
  href: string;
  label: string;
}

/**
 * Où faire une mission, par `missionType` (src/lib/missions/catalog.ts). Pas d'entrée = pas de page dédiée aujourd'hui :
 * recyclage, fabrication et échange de cartes en auront une avec l'atelier.
 */
const LINKS: Readonly<Record<string, MissionLink>> = {
  STEAM_PLAY_MINUTES: { href: "/bibliotheque", label: "Choisir un jeu" },
  STEAM_PARTY: { href: "/jouer-maintenant", label: "Trouver des potes" },
  SESSION_VALIDATED: { href: "/sessions", label: "Voir les soirées" },
  BOOSTER_OPENED: { href: "/cartes", label: "Voir mes boosters" },
  WISHLIST_VOTED: { href: "/wishlist", label: "Aller voter" },
  WISHLIST_PROPOSED: { href: "/wishlist", label: "Proposer un jeu" },
  AVAILABILITY_SET: { href: "/disponibilites", label: "Mes disponibilités" },
  TIERLIST_RANKED: { href: "/tierlist", label: "Classer des jeux" },
  QUIZ_FINISHED: { href: "/mini-jeux/quiz", label: "Faire le quiz" },
};

/** Une mission « booster » tirée avant la fermeture du jeu de cartes ne doit pas mener à une page fermée. */
export function missionLink(missionType: string, cardsOpen: boolean): MissionLink | null {
  const link = Object.hasOwn(LINKS, missionType) ? LINKS[missionType] : null;
  return link && (cardsOpen || link.href !== "/cartes") ? link : null;
}
