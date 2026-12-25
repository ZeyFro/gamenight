import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { formatDay } from "@/components/cartes/album-format";
import { AlbumCards } from "@/components/cartes/AlbumCards";
import { AlbumHero } from "@/components/cartes/AlbumProgress";
import { CartesTabs } from "@/components/cartes/CartesTabs";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { pageMetadata } from "@/lib/page-title";
import { V6AlbumPage } from "@/components/v6/V6AlbumPage";
import { isV6Enabled } from "@/lib/v6";
import { getAlbumGameScreen, getAlbumGamesScreen, getAlbumRewardsScreen } from "../../reads";

type Props = { params: Promise<{ jeu: string }> };

/** Next laisse le segment encodé. Une séquence invalide (`%E0`) est un jeu inconnu. */
function gameKeyOf(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch (error) {
    if (error instanceof URIError) return null;
    throw error;
  }
}

/** Partagé par le titre et la page : une seule lecture. */
const readGame = cache(async (segment: string) => {
  const key = gameKeyOf(segment);
  return key === null ? null : getAlbumGameScreen(key);
});

export async function generateMetadata({ params }: Props) {
  const album = await readGame((await params).jeu);
  return pageMetadata(album?.state === "ok" && album.game ? `Album ${album.game.name}` : "Album");
}

export default async function AlbumGamePage({ params }: Props) {
  const album = await readGame((await params).jeu);
  if (!album || album.state === "disabled") notFound();
  if (album.state !== "ok") redirect("/");
  const { game, cards, cardsAvailable } = album;
  if (!game) notFound();
  const rewards = await getAlbumRewardsScreen();
  if (isV6Enabled()) {
    const album = await getAlbumGamesScreen();
    return <V6AlbumPage game={game} games={album.state === "ok" ? album.games : [game]} cards={cards} cardsAvailable={cardsAvailable} rewards={rewards.state === "ok" ? rewards : null} />;
  }
  const completed = rewards.state === "ok" ? rewards.completedGames.find((row) => row.key === game.key) : undefined;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader title={game.name} />
      <CartesTabs active="/cartes/album" />
      <Link href="/cartes/album" className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-medium text-accent hover:underline"><span aria-hidden="true">←</span> Tous les jeux</Link>
      <AlbumHero
        title="Ta progression" completion={game.completion} missingExclusive={game.missingExclusive}
        note={completed && `Jeu complété le ${formatDay(completed.completedAt)} : ta récompense est dans l'album.`}
      />
      {cards.length === 0 && (
        <EmptyState icon="🃏" title="Tu n'as encore aucune carte de ce jeu." action={cardsAvailable ? <ButtonLink href="/cartes" variant="primary">Voir mes boosters</ButtonLink> : undefined} />
      )}
      <AlbumCards rarities={game.byRarity} cards={cards} />
    </div>
  );
}
