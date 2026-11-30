import type { TowerSeasonHonours } from "@/lib/tower-season-awards";

/**
 * Distinctions de saison The Tower d'un membre (C050) : titres et cadres encore valables (jusqu'à la fin de la
 * saison suivante) puis badges à vie. Cosmétique seulement ; rien n'est rendu sans distinction.
 * Chaque libellé commence par « Palmarès : » (audit visuel du 23/11/2026, A04) : « Champion · Été · 2026 » est une saison
 * TERMINÉE, jamais la saison en cours affichée sur l'accueil et dans The Tower.
 */
export function TowerSeasonTitles({ honours }: { honours: TowerSeasonHonours }) {
  return <>
    {honours.active.map(award => <span key={`title-${award.seasonName}`} className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold text-foreground" style={{ borderColor: award.frameHex }} title="Distinction Tower valable jusqu’à la fin de la saison suivante">Palmarès : {award.title}</span>)}
  </>;
}

export function TowerSeasonBadges({ honours }: { honours: TowerSeasonHonours }) {
  if (!honours.badges.length) return null;
  return <ul className="flex flex-wrap gap-2" aria-label="Badges de saison The Tower">
    {honours.badges.map(badge => <li key={`badge-${badge.seasonStartAt.toISOString()}`} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-xs text-foreground" title="Badge de saison The Tower, gardé à vie">
      <span aria-hidden="true">{badge.emoji}</span>Palmarès : {badge.label}
    </li>)}
  </ul>;
}
