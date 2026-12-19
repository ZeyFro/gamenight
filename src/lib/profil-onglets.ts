/**
 * Les 5 onglets du profil et les sous-pages qu'ils regroupent. Les anciennes adresses (`/profil/parametres`, `/profil/badges`…)
 * restent toutes valides : chacune appartient à un onglet, qui est alors actif. Les liens « externes » (The Tower, Ascension…)
 * mènent hors de `/profil` : ils ne rendent donc jamais un onglet actif.
 */
export type ProfilOngletId = "apercu" | "defis" | "jeux" | "recompenses" | "reglages";

export type ProfilSousPage = { href: string; label: string; flag?: "customization" | "account" };

export type ProfilOnglet = {
  id: ProfilOngletId;
  label: string;
  /** Page d'arrivée de l'onglet (aussi la cible de `?onglet=<id>` sur `/profil`). */
  href: string;
  sousPages: readonly ProfilSousPage[];
};

export const PROFIL_ONGLETS: readonly ProfilOnglet[] = [
  {
    id: "apercu",
    label: "Aperçu",
    href: "/profil",
    sousPages: [
      { href: "/profil", label: "Résumé" },
      { href: "/profil/historique", label: "Historique soirées" },
      { href: "/profil/saisons", label: "Saisons" },
      { href: "/profil/lore", label: "Lore du groupe" },
    ],
  },
  {
    id: "defis",
    label: "Défis",
    href: "/profil/defis",
    sousPages: [
      { href: "/profil/defis", label: "Mes défis" },
      { href: "/tower", label: "The Tower" },
      { href: "/tower/palmares", label: "Palmarès Tower" },
      { href: "/equipes", label: "Mes familles" },
    ],
  },
  {
    id: "jeux",
    label: "Jeux et rôles",
    href: "/profil/jeux",
    sousPages: [
      { href: "/profil/jeux", label: "Préférences et comptes" },
      { href: "/profil/tierlist", label: "Jeux classés" },
      { href: "/profil/roles", label: "Mes rôles de jeu" },
    ],
  },
  {
    id: "recompenses",
    label: "Récompenses",
    href: "/profil/superlatifs",
    sousPages: [
      { href: "/profil/superlatifs", label: "Récompenses gagnées" },
      { href: "/profil/badges", label: "Badges" },
      { href: "/ascension", label: "Ascension (XP et Tower)" },
      { href: "/profil/boutique", label: "Boutique XP" },
      { href: "/profil/personnalisation", label: "Personnalisation", flag: "customization" },
    ],
  },
  {
    id: "reglages",
    label: "Réglages",
    href: "/profil/parametres",
    sousPages: [
      { href: "/profil/parametres", label: "Notifications et profil" },
      { href: "/profil/compte", label: "Compte et données", flag: "account" },
    ],
  },
];

/** Onglet d'une adresse du profil (`null` hors profil, ou adresse inconnue : rien n'est surligné à tort). */
export function profilOngletForPath(pathname: string): ProfilOngletId | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  for (const onglet of PROFIL_ONGLETS) {
    if (onglet.sousPages.some((page) => page.href === path)) return onglet.id;
  }
  return null;
}

/** Page d'arrivée d'un `?onglet=` (valeur inconnue ou répétée : `null`, la page garde son contenu). */
export function profilHrefForOnglet(value: string | string[] | undefined): string | null {
  if (typeof value !== "string") return null;
  const onglet = PROFIL_ONGLETS.find((candidate) => candidate.id === value);
  return onglet ? onglet.href : null;
}
