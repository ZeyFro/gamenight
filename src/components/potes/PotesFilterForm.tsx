import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { GameLevelFilter } from "@/lib/game-level-filter";
import { GAME_LEVELS, GAME_LEVEL_LABELS } from "@/lib/game-levels-rules";
import { COMMUNITY_PREFERENCES, PLAY_HABITS, PLAYER_LANGUAGES, type PlayerMatchingFilters } from "@/lib/player-matching-rules";

/**
 * Mobile : un `<select>` prend par défaut la largeur de son option la plus longue (un nom de jeu IGDB peut
 * dépasser 900 px). Dans une ligne `flex-wrap`, le champ ne descend jamais sous cette largeur et toute la page
 * défile à l'horizontale. Champ borné à la largeur disponible (`max-w-full min-w-0`) et liste à 100 % de son
 * champ, texte coupé par « … ».
 */
export const FILTER_FIELD_CLASS = "grid min-w-0 max-w-full grid-cols-1 gap-1 text-sm";
export const FILTER_CONTROL_CLASS = "w-full min-w-0 max-w-full truncate rounded-lg border border-border bg-background px-3 py-2 text-base";

export function PotesFilterForm({
  levelsEnabled,
  importedRanksEnabled,
  matchingEnabled,
  gameQuery,
  levelGames,
  levelFilter,
  rankFilter,
  matchingFilter,
  interestTags,
  levelFilterInvalid,
  matchingFilterInvalid,
}: {
  levelsEnabled: boolean;
  importedRanksEnabled: boolean;
  matchingEnabled: boolean;
  gameQuery: string;
  levelGames: readonly { id: string; name: string }[];
  levelFilter: GameLevelFilter;
  rankFilter: string;
  matchingFilter: PlayerMatchingFilters;
  interestTags: readonly { id: string; name: string }[];
  levelFilterInvalid: boolean;
  matchingFilterInvalid: boolean;
}) {
  return (
    <Card className="min-w-0">
      <form action="/potes" method="get" className="flex min-w-0 flex-wrap items-end gap-3">
        {levelsEnabled && <>
          <label className={FILTER_FIELD_CLASS}>Recherche de jeu
            <input name="gameQuery" type="search" maxLength={100} defaultValue={gameQuery} placeholder="Ex. Valheim" className={FILTER_CONTROL_CLASS} />
          </label>
          <label className={FILTER_FIELD_CLASS}>Jeu
            <select name="gameId" defaultValue={levelFilter.gameId ?? ""} className={FILTER_CONTROL_CLASS}><option value="">Choisir un jeu</option>{levelGames.map((game) => <option key={game.id} value={game.id} title={game.name}>{game.name}</option>)}</select>
          </label>
          <label className={FILTER_FIELD_CLASS}>Niveau de jeu
            <select name="level" defaultValue={levelFilter.level ?? ""} className={FILTER_CONTROL_CLASS}><option value="">Tous</option>{GAME_LEVELS.map((level) => <option key={level} value={level}>{GAME_LEVEL_LABELS[level]}</option>)}</select>
          </label>
          <label className={FILTER_FIELD_CLASS}>Comparaison
            <select name="levelMatch" defaultValue={levelFilter.levelMatch ?? ""} className={FILTER_CONTROL_CLASS}><option value="">Ce niveau ou plus</option><option value="exact">Ce niveau exactement</option></select>
          </label>
        </>}
        {importedRanksEnabled && <label className={FILTER_FIELD_CLASS}>Rang importé
          <input name="rank" type="search" maxLength={100} defaultValue={rankFilter} placeholder="Ex. Gold, FACEIT 8" className={FILTER_CONTROL_CLASS} />
        </label>}
        {matchingEnabled && <>
          <label className={FILTER_FIELD_CLASS}>Langue
            <select name="language" defaultValue={matchingFilter.language ?? ""} className={FILTER_CONTROL_CLASS}><option value="">Toutes</option>{PLAYER_LANGUAGES.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}</select>
          </label>
          <label className={FILTER_FIELD_CLASS}>Habitude
            <select name="habit" defaultValue={matchingFilter.habit ?? ""} className={FILTER_CONTROL_CLASS}><option value="">Toutes</option>{PLAY_HABITS.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}</select>
          </label>
          <label className={FILTER_FIELD_CLASS}>Ambiance
            <select name="preference" defaultValue={matchingFilter.preference ?? ""} className={FILTER_CONTROL_CLASS}><option value="">Toutes</option>{COMMUNITY_PREFERENCES.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}</select>
          </label>
          <label className={FILTER_FIELD_CLASS}>Centre d’intérêt
            <select name="tagId" defaultValue={matchingFilter.tagId ?? ""} className={FILTER_CONTROL_CLASS}><option value="">Tous</option>{interestTags.map((tag) => <option key={tag.id} value={tag.id} title={tag.name}>{tag.name}</option>)}</select>
          </label>
        </>}
        <Button type="submit" size="sm">Appliquer les filtres</Button>
        <Link href="/potes" className="text-sm text-accent">Réinitialiser</Link>
      </form>
      {levelFilterInvalid && <p role="alert" className="mt-2 text-sm text-destructive">Choisis un jeu pour filtrer par niveau de jeu.</p>}
      {matchingFilterInvalid && <p role="alert" className="mt-2 text-sm text-destructive">Choisis parmi les options proposées.</p>}
      {levelGames.length === 0 && levelsEnabled && <p className="mt-2 text-sm text-muted">Aucun jeu ne correspond à cette recherche.</p>}
    </Card>
  );
}
