import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import { getGameOwnerCounts, getTotalUserCount, toFilterableGame } from "@/lib/game-library";
import { uniqueLibraryGames } from "@/lib/game-search";
import { collectAvailableGenres, matchesGameFilters, parseGameFilters } from "@/lib/game-filters";
import { BibliothequeGrid } from "@/components/BibliothequeGrid";
import { LibraryTabs } from "@/components/LibraryTabs";
import { GameFilterDrawer } from "@/components/GameFilterDrawer";
import { CoopEnrichmentTrigger } from "@/components/CoopEnrichmentTrigger";
import { MarkAllCoopButton } from "@/components/MarkAllCoopButton";
import { ButtonLink } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { isGamePlatformsEnabled } from "@/lib/game-platforms";
import { pageMetadata } from "@/lib/page-title";
import { plural } from "@/lib/plural";

export const metadata = pageMetadata("Bibliothèque");

export default async function BibliothequePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  const [userGames, ownerCounts, totalUsers] = await Promise.all([
    prisma.userGame.findMany({
      where: { userId: user.id, owned: true },
      include: { game: true },
      orderBy: { game: { name: "asc" } },
    }),
    getGameOwnerCounts(user.id),
    getTotalUserCount(user.id),
  ]);

  // 7 (constat du 03/12/2026) : une même personne voyait deux cartes pour un jeu (fiche IGDB + fiche Steam).
  // On replie les doublons À LA LECTURE, en préférant la fiche reliée à Steam ; aucune ligne n'est supprimée
  // en base (un vrai dédoublonnage demanderait une migration, proposée en tête de PR).
  const allGames = uniqueLibraryGames(userGames.map(({ game }) => game));
  // PR "Import biblio Steam Family" — comment CE user possède chaque jeu
  // (Steam perso / famille copier-coller / manuel), pour le badge
  // "Familial" et le filtre "Provenance" ci-dessous.
  const ownershipByGameId = new Map(userGames.map((ug) => [ug.gameId, ug.source]));
  const filterableGames = allGames.map((game) =>
    toFilterableGame(game, ownershipByGameId.get(game.id))
  );
  const filters = parseGameFilters(await searchParams);
  const filteredGames = allGames.filter((game, index) =>
    matchesGameFilters(filterableGames[index], ownerCounts.get(game.id) ?? 0, filters)
  );

  const gamesNeedingEnrichment = allGames
    .filter((game) => !game.igdbDetails)
    .map((game) => game.id);

  // PR 32.6, Bloc B — jeux pas encore vérifiés (ni backfill Steam/IGDB
  // concluant, ni confirmation humaine), affiché en badge sur l'onglet
  // "À vérifier".
  const toVerifyCount = allGames.filter(
    (game) => !game.isCoop && !game.playInfoManual
  ).length;

  // Bonus Bloc B : quand le filtre "Coop" est le SEUL filtre de mode
  // actif, la liste affichée est déjà entièrement coop — proposer de
  // confirmer ces jeux d'un coup (`playInfoManual: true`) pour les
  // protéger du prochain backfill automatique.
  const onlyCoopFilterActive =
    filters.modes.length === 1 && filters.modes[0] === "coop";
  const visibleCoopGameIds = onlyCoopFilterActive
    ? filteredGames.map((game) => game.id)
    : [];

  const games = filteredGames.map((game) => ({
    id: game.id,
    name: game.name,
    coverUrl: game.coverUrl,
    source: game.source,
    isCoop: game.isCoop,
    minPlayers: game.minPlayers,
    maxPlayers: game.maxPlayers,
    ownershipSource: ownershipByGameId.get(game.id),
  }));

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <PageHeader
        eyebrow="Ta collection"
        title="Ma bibliothèque"
        description="Les jeux que tu possèdes, prêts à être proposés pour la prochaine soirée."
        actions={<>
          {/* Ajout rapide et populaires par plateforme (GAME_PLATFORMS_ENABLED) : page livrée sans aucun lien d’accès avant l’audit du 23/11. */}
          {isGamePlatformsEnabled() && (
            <ButtonLink href="/bibliotheque/plateformes" variant="secondary" fullWidthOnMobile>
              🎮 Par plateforme
            </ButtonLink>
          )}
          <ButtonLink href="/bibliotheque/ajouter" variant="primary" fullWidthOnMobile>
            + Ajouter un jeu
          </ButtonLink>
        </>}
      />

      <LibraryTabs active="perso" toVerifyCount={toVerifyCount} />

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {games.length} {plural(games.length, "jeu", "jeux")}
          {filteredGames.length !== allGames.length && ` sur ${allGames.length}`}
        </p>
        <GameFilterDrawer
          availableGenres={collectAvailableGenres(filterableGames)}
          maxOwners={totalUsers}
          personal
        />
      </div>

      {onlyCoopFilterActive && <MarkAllCoopButton gameIds={visibleCoopGameIds} />}

      <CoopEnrichmentTrigger
        active={filters.modes.includes("coop")}
        gameIds={gamesNeedingEnrichment}
      />

      <BibliothequeGrid games={games} />
    </div>
  );
}
