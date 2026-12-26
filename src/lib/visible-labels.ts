/**
 * Libellés affichés en français pour des données dont les identifiants
 * techniques restent inchangés (A16) : trophées de groupe (clé stable
 * `GroupAchievement.key`) et badges (`Badge.name`, unique en base).
 *
 * On traduit à l'affichage, jamais dans le schéma ni dans les lignes
 * existantes : une communauté déjà seedée garde ses noms techniques en base
 * et l'accueil montre tout de même le libellé français. Un nom absent de la
 * table retombe sur la valeur stockée.
 */
const GROUP_ACHIEVEMENT_LABELS: Record<string, string> = {
  squad: "Escouade",
  century: "Centenaire",
  "full-house": "Tout le groupe",
};

/** Libellé affiché d'un trophée de groupe (clé `key`, nom stocké en repli). */
export function groupAchievementLabel(achievement: { key: string; name: string }): string {
  return GROUP_ACHIEVEMENT_LABELS[achievement.key] ?? achievement.name;
}

const BADGE_LABELS: Record<string, string> = {
  "Community leader": "Pilier de la communauté",
  // A16 (constat du 03/12/2026) : les badges créés en anglais s'affichent en français. La clé reste
  // `Badge.name` en base — aucune migration de données, aucun renommage du seed.
  "First Blood": "Première soirée",
  GOAT: "Légende",
  // 100 soirées : « LÉGENDE » se confondait avec « Légende » (50). La clé `Badge.name` ne change pas.
  LÉGENDE: "Immortel",
  Challenger: "As des défis",
  "High Roller": "Gros parieur",
  "All In": "Tapis",
  Star: "Étoile",
};

/** Libellé affiché d'un badge (`Badge.name` sert de clé, aucun autre identifiant stable). */
export function badgeLabel(name: string): string {
  return BADGE_LABELS[name] ?? name;
}
