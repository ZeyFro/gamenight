import { AlbumRewards } from "@/components/cartes/AlbumRewards";
import { isProfileCustomizationEnabled } from "@/lib/profile-cosmetics";
import type { AlbumGame } from "@/lib/tcg/album-game-rules";
import { ALBUM_RARITY_ORDER } from "@/lib/tcg/album-rules";
import type { AlbumRewardsScreen, OwnedCard } from "@/lib/tcg/screen-reads";
import { V6Album } from "./V6Album";
import { V6CardsPage } from "./V6CardsPage";

/** Jeu ouvert par défaut : celui où le joueur a le plus de cartes au catalogue (à égalité, l'ordre de la liste). */
export function defaultAlbumGame(games: AlbumGame[]): AlbumGame | undefined {
  return games.reduce<AlbumGame | undefined>((best, game) => (!best || game.completion.owned > best.completion.owned ? game : best), undefined);
}

export function V6AlbumPage({ game, games, cards, cardsAvailable, rewards }: { game: AlbumGame; games: AlbumGame[]; cards: OwnedCard[]; cardsAvailable: boolean; rewards: AlbumRewardsScreen | null }) {
  const choices = games.map(({ key, name, completion: { owned, total } }) => ({ key, name, owned, total }));
  // Les plus rares d'abord ; à rareté égale, l'ordre de la lecture est conservé.
  const rarestFirst = [...cards].sort((a, b) => ALBUM_RARITY_ORDER.indexOf(b.rarity) - ALBUM_RARITY_ORDER.indexOf(a.rarity));
  return (
    <V6CardsPage title="Album" active="/cartes/album">
      <V6Album key={game.key} game={game} choices={choices} cards={rarestFirst} cardsAvailable={cardsAvailable} won={rewards?.completedGames.some((row) => row.key === game.key) ?? false} />
      {rewards && <AlbumRewards rewards={rewards} customizationOpen={isProfileCustomizationEnabled()} />}
    </V6CardsPage>
  );
}
