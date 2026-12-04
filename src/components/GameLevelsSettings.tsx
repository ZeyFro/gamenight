import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { listGameLevelChoices, listOwnGameLevels } from "@/lib/game-levels";
import { plural } from "@/lib/plural";
import { GAME_LEVELS, GAME_LEVEL_LABELS, isGameLevelsEnabled, MAX_GAME_LEVELS_PER_USER } from "@/lib/game-levels-rules";
import { removeGameLevelAction, setGameLevelAction } from "@/app/profil/game-level-actions";
import { RATE_LIMIT_MESSAGE } from "@/lib/rate-limit";

const FEEDBACK: Record<string, string> = {
  saved: "Niveau de jeu enregistré.", removed: "Niveau de jeu retiré.", invalide: "Choisis un jeu et un niveau de jeu valides.",
  invalid_game: "Ce jeu n’existe pas.", limit: `Tu peux déclarer jusqu’à ${MAX_GAME_LEVELS_PER_USER} jeux.`,
  indisponible: "Cette fonction n’est pas activée.", rate_limited: RATE_LIMIT_MESSAGE,
};

/** Section « Mes niveaux de jeu » de /profil/parametres. Rien n'est rendu (ni lu) flag éteint. */
export async function GameLevelsSettings({ userId, feedback, query }: { userId: string; feedback?: string; query?: string }) {
  if (!isGameLevelsEnabled()) return null;
  const [levels, { choices, total }] = await Promise.all([
    listOwnGameLevels(userId),
    listGameLevelChoices(userId, { query }),
  ]);
  return <Card className="flex flex-col gap-4">
    <h2 className="font-semibold">Mes niveaux de jeu</h2>
    <p className="text-sm text-muted">Niveau de jeu auto-déclaré, facultatif, visible par les membres autorisés à consulter ta fiche. Si tu masques ton profil, tes niveaux de jeu ne sont pas visibles non plus.</p>
    {feedback && FEEDBACK[feedback] && <p role={feedback === "saved" || feedback === "removed" ? "status" : "alert"} className="text-sm">{FEEDBACK[feedback]}</p>}
    {levels.length > 0 && <ul className="grid gap-2">
      {levels.map((entry) => <li key={entry.gameId} className="flex items-center justify-between gap-3 text-sm">
        <span className="min-w-0 break-words">{entry.gameName} · <strong>{GAME_LEVEL_LABELS[entry.level]}</strong></span>
        <form action={removeGameLevelAction}><input type="hidden" name="gameId" value={entry.gameId} /><Button type="submit" size="sm">Retirer</Button></form>
      </li>)}
    </ul>}
    <form method="get" className="flex flex-wrap items-end gap-2" role="search" aria-label="Chercher un jeu de ma bibliothèque">
      <label className="grid min-w-0 flex-1 gap-1 text-sm">Chercher un jeu
        <input type="search" name="q" defaultValue={query ?? ""} placeholder="Nom du jeu" className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-3 text-base" />
      </label>
      <Button type="submit" size="sm" variant="secondary">Chercher</Button>
      {query && <Link href="/profil/parametres" className="text-sm text-accent hover:underline">Effacer</Link>}
    </form>
    {total > choices.length && <p role="status" className="text-xs text-muted">
      {choices.length} {plural(choices.length, "jeu", "jeux")} sur {total} {plural(total, "affiché", "affichés")} : précise la recherche pour retrouver les autres.
    </p>}
    {query && choices.length === 0 && <p className="text-xs text-muted">Aucun jeu de ta bibliothèque ne correspond à « {query} ».</p>}
    <form action={setGameLevelAction} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
      <label className="grid min-w-0 grid-cols-1 gap-1 text-sm">Jeu
        <select name="gameId" required defaultValue="" className="w-full min-w-0 max-w-full truncate rounded-lg border border-border bg-background px-3 py-3 text-base">
          <option value="" disabled>{query ? "Choisir parmi les jeux trouvés" : "Choisir un jeu de ma bibliothèque"}</option>
          {choices.map((game) => <option key={game.id} value={game.id} title={game.name}>{game.name}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">Niveau de jeu
        <select name="level" required defaultValue="INTERMEDIAIRE" className="rounded-lg border border-border bg-background px-3 py-3 text-base">
          {GAME_LEVELS.map((level) => <option key={level} value={level}>{GAME_LEVEL_LABELS[level]}</option>)}
        </select>
      </label>
      <Button type="submit" variant="primary" className="self-end">Enregistrer</Button>
    </form>
  </Card>;
}
