import { notFound, redirect } from "next/navigation";
import { AlbumGames } from "@/components/cartes/AlbumGames";
import { AlbumHero } from "@/components/cartes/AlbumProgress";
import { AlbumRewards } from "@/components/cartes/AlbumRewards";
import { CartesTabs } from "@/components/cartes/CartesTabs";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { pageMetadata } from "@/lib/page-title";
import { boostersFill } from "@/lib/tcg/album-game-rules";
import { isProfileCustomizationEnabled } from "@/lib/profile-cosmetics";
import { V6AlbumPage, defaultAlbumGame } from "@/components/v6/V6AlbumPage";
import { V6CardsPage } from "@/components/v6/V6CardsPage";
import { isV6Enabled } from "@/lib/v6";
import { getAlbumGameScreen, getAlbumGamesScreen, getAlbumRewardsScreen } from "../reads";

export const metadata = pageMetadata("Album");

export default async function AlbumPage() {
  const album = await getAlbumGamesScreen();
  if (album.state === "disabled") notFound();
  if (album.state !== "ok") redirect("/");
  // Donne d'abord une récompense due : l'album est le seul endroit qui la montre.
  const rewards = await getAlbumRewardsScreen();
  if (isV6Enabled()) {
    const first = defaultAlbumGame(album.games);
    const screen = first && await getAlbumGameScreen(first.key);
    if (!screen || screen.state !== "ok" || !screen.game) {
      return <V6CardsPage title="Album" active="/cartes/album"><p className="v6-empty">Aucune carte à collectionner pour l’instant. Reviens bientôt.</p></V6CardsPage>;
    }
    return <V6AlbumPage game={screen.game} games={album.games} cards={screen.cards} rewards={rewards.state === "ok" ? rewards : null} />;
  }
  const panel = rewards.state === "ok" && <AlbumRewards rewards={rewards} customizationOpen={isProfileCustomizationEnabled()} />;
  const won = rewards.state === "ok" && rewards.completedGames.length > 0;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader title="Album" />
      <CartesTabs active="/cartes/album" />
      {album.games.length === 0 ? (
        <EmptyState icon="🃏" title="Aucune carte à collectionner pour l'instant. Reviens bientôt." />
      ) : (
        <>
          <AlbumHero title="Ta collection" completion={album.overall} missingExclusive={album.missingExclusive} />
          {album.overall.owned === 0 && (
            <EmptyState icon="🃏" {...(boostersFill({ completion: album.overall, missingExclusive: album.missingExclusive })
              ? { title: "Ton album est vide : ouvre un premier booster.", action: <ButtonLink href="/cartes" variant="primary">Voir mes boosters</ButtonLink> }
              : { title: "Ton album est vide pour l'instant." })} />
          )}
          {won && panel}
          <AlbumGames games={album.games} />
          {!won && panel}
        </>
      )}
    </div>
  );
}
