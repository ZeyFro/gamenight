import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { uniqueGameOptions } from "@/lib/game-search";
import { creationMemberUserWhere } from "@/lib/community-isolation";
import { RATE_LIMIT_MESSAGE } from "@/lib/rate-limit";
import { TOURNAMENT_QUOTA_ERROR_KEY, TOURNAMENT_QUOTA_MESSAGE } from "@/lib/creation-quota";
import { VALIDATION_ERROR_KEY, VALIDATION_ERROR_MESSAGE } from "@/lib/validations";
import { Card } from "@/components/ui/Card";
import { TournamentCreateForm } from "@/components/tournois/TournamentCreateForm";
import type { NotifyRecipientCandidate } from "@/components/NotifyRecipientsField";
import { pageMetadata } from "@/lib/page-title";
import { isTournamentPrivateEnabled } from "@/lib/tournament-private";

export const metadata = pageMetadata("Créer un tournoi");

const TOURNAMENT_ERROR_MESSAGES: Record<string, string> = {
  rate_limited: RATE_LIMIT_MESSAGE,
  [TOURNAMENT_QUOTA_ERROR_KEY]: TOURNAMENT_QUOTA_MESSAGE,
  [VALIDATION_ERROR_KEY]: VALIDATION_ERROR_MESSAGE,
};

/** Sprint 5 (FEATURE 1, Tournois Bracket) — formulaire de création : nom, jeu (biblio commune), nombre de places (4/6/8). */
export default async function CreerTournoiPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  const { error } = await searchParams;
  const errorMessage = error ? (TOURNAMENT_ERROR_MESSAGES[error] ?? null) : null;

  // igdbId inclus (en plus de id/name) : nécessaire à `TournamentGameField`
  // pour ne pas afficher deux fois le même jeu (biblio locale + résultat
  // IGDB) quand ils partagent le même identifiant externe.
  // Même dédoublonnage que la bibliothèque (`uniqueGameOptions`) : une fiche Steam et sa fiche IGDB
  // (ex. « 9 Kings ») ne doivent apparaître qu'une fois. Ordre stable (nom puis id).
  const games = uniqueGameOptions(
    await prisma.game.findMany({
      select: { id: true, name: true, igdbId: true, steamAppId: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    })
  ).map(({ id, name, igdbId }) => ({ id, name, igdbId }));

  // V2 (notifications maîtrisées) — potes pouvant être mentionnés à
  // l'ouverture des inscriptions, même source que `NotifyRecipientsField`
  // pour les soirées (`/sessions`). Pas de regroupement par tag ici
  // (`tagIds: []`) : non demandé pour les tournois, `NotifyRecipientsField`
  // masque déjà les chips de tag quand la liste est vide.
  const potesRaw = await prisma.user.findMany({
    // Multi-communautés (PR4) : membres de la communauté active du créateur.
    where: { AND: [{ id: { not: user.id } }, await creationMemberUserWhere(user.id)] },
    select: { id: true, discordName: true, discordAvatar: true, color: true },
    orderBy: { discordName: "asc" },
  });
  const potes: NotifyRecipientCandidate[] = potesRaw.map((p) => ({ ...p, tagIds: [] }));

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-xl font-semibold text-foreground sm:text-2xl">🏆 Créer un tournoi</h1>

      {errorMessage && (
        <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{errorMessage}</p>
      )}

      <Card>
        <TournamentCreateForm localGames={games} potes={potes} privateEnabled={isTournamentPrivateEnabled()} />
      </Card>
    </div>
  );
}
