import "server-only";
import { readAsMember, type ScreenState } from "@/lib/session-member";
import { boosterDayKey } from "@/lib/tcg/booster-rules";
import { isCardExtrasActive, isCardPityActive, isCardTradesActive, isTcgEnabled, isTcgUsagesActive } from "@/lib/tcg/config";
import {
  readAlbumGame,
  readAlbumGames,
  readAlbumRewards,
  readBoosterScreen,
  readMyProfileCards,
  readProfileCards,
  readWorkshop,
  readXpBoostScreen,
  type AlbumGameScreen,
  type AlbumGamesScreen,
  type AlbumRewardsScreen,
  type BoosterScreen,
  type ProfileCardsScreen,
  type ProfileCardsView,
  type WorkshopScreen,
  type XpBoostScreen,
} from "@/lib/tcg/screen-reads";
import { readPity, type PityScreen } from "@/lib/tcg/pity-service";
import { CARD_RELEASES, upcomingReleases, type UpcomingRelease } from "@/lib/tcg/release-calendar";
import { readTrades, type TradeScreen } from "@/lib/tcg/trade-service";
import { albumGameKeySchema, memberIdSchema } from "@/lib/validations";

/**
 * Lectures des cartes pour les composants serveur (contrat : docs/CARTES_MISSIONS_ECRANS.md). Aucune ouverture de booster, et aucune
 * écriture sauf `getAlbumRewardsScreen`, qui rattrape une récompense d'album due. Interrupteur puis session vérifiés ici ; le membre
 * est toujours celui de la session.
 */

export async function getBoosterScreen(): Promise<ScreenState<BoosterScreen>> {
  return readAsMember(isTcgEnabled(), (member) => readBoosterScreen(member));
}

export async function getWorkshopScreen(): Promise<ScreenState<WorkshopScreen>> {
  return readAsMember(isTcgEnabled(), readWorkshop);
}

export async function getAlbumGamesScreen(): Promise<ScreenState<AlbumGamesScreen>> {
  return readAsMember(isTcgUsagesActive(), readAlbumGames);
}

/** `gameKey` : `AlbumGame.key`, peut venir de l'URL. Clé invalide = jeu inconnu (`game: null`). */
export async function getAlbumGameScreen(gameKey: string): Promise<ScreenState<AlbumGameScreen>> {
  return readAsMember(isTcgUsagesActive(), async (member) => {
    const key = albumGameKeySchema.safeParse(gameKey);
    return key.success ? readAlbumGame(member, key.data) : { game: null, cards: [], cardsAvailable: false };
  });
}

/** Jeux complétés et récompenses. Donne d'abord ce qui est dû et manque encore (idempotent, sans annonce). */
export async function getAlbumRewardsScreen(): Promise<ScreenState<AlbumRewardsScreen>> {
  return readAsMember(isTcgUsagesActive(), readAlbumRewards);
}

export async function getMyProfileCardsScreen(): Promise<ScreenState<ProfileCardsScreen>> {
  return readAsMember(isTcgUsagesActive(), readMyProfileCards);
}

/**
 * Cartes choisies par un AUTRE membre. `profile: null` = membre inconnu ou hors de la communauté active du lecteur. Ne remplace pas le
 * contrôle d'accès à la fiche (`getPoteAccess` : profil masqué, amis seulement), que la page fait avant.
 */
export async function getMemberProfileCards(targetUserId: string): Promise<ScreenState<{ profile: ProfileCardsView | null }>> {
  return readAsMember(isTcgUsagesActive(), async (member) => {
    const target = memberIdSchema.safeParse(targetUserId);
    return { profile: target.success ? await readProfileCards(member, target.data) : null };
  });
}

export async function getXpBoostScreen(): Promise<ScreenState<XpBoostScreen>> {
  return readAsMember(isTcgUsagesActive(), (member) => readXpBoostScreen(member));
}

export async function getTradeScreen(): Promise<ScreenState<TradeScreen>> {
  return readAsMember(isCardTradesActive(), (member) => readTrades(member));
}

/** Un jeu qui a déjà des cartes au catalogue n'est plus « à venir ». */
export async function getReleaseScreen(): Promise<ScreenState<{ releases: UpcomingRelease[] }>> {
  return readAsMember(isCardExtrasActive(), async (member) => {
    const { games } = await readAlbumGames(member);
    return { releases: upcomingReleases(CARD_RELEASES, games.map((game) => game.name), boosterDayKey(new Date())) };
  });
}

export async function getPityScreen(): Promise<ScreenState<PityScreen>> {
  return readAsMember(isCardPityActive(), readPity);
}
