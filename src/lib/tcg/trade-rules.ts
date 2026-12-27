import type { CardRarity, CardTradeReportReason, CardTradeStatus } from "@prisma/client";
import { albumGameKey } from "@/lib/tcg/album-game-rules";
import { rarityRank } from "@/lib/tcg/rarity-display";

/**
 * Échanges entre amis (T05), règles pures. Valeurs PROPOSÉES, À VALIDER PAR MAXIME (le cahier ne fixe que : amis, même rareté, 3 par jour).
 */

/** Durée d'une offre : au-delà, elle expire et libère le doublon promis. */
export const TRADE_OFFER_DAYS = 7;
/** Offres envoyées en attente par joueur, une seule par ami. */
export const TRADE_PENDING_MAX = 5;
/** Offres envoyées par joueur et par jour, annulées comprises : évite de harceler un ami. */
export const TRADE_OFFERS_PER_DAY = 20;
export const TRADE_NOTE_MAX = 300;

/** Une carte échangeable (active, non exclusive) possédée par un joueur. */
export interface StockCard {
  cardId: string;
  setCode: string;
  game: string | null;
  rarity: CardRarity;
  /** Doublons libres (`spareCopies`). */
  spare: number;
}

/** Ce qu'un ami peut me donner, SANS dire quelles cartes : un jeu, une rareté, un nombre. */
export interface TradeWish {
  gameKey: string;
  game: string;
  rarity: CardRarity;
  count: number;
}

export interface TradeMatch {
  wishes: TradeWish[];
  /** Mes doublons libres qui manquent à cet ami. */
  wantedCardIds: string[];
  /** « Ça colle » : raretés où il a ce qui me manque ET où il lui manque un de mes doublons. */
  rarities: CardRarity[];
}

/** Doublons libres de `from` que `to` ne possède pas. */
export function tradableFor(from: readonly StockCard[], to: readonly StockCard[]): StockCard[] {
  const owned = new Set(to.map((card) => card.cardId));
  return from.filter((card) => card.spare > 0 && !owned.has(card.cardId));
}

export function matchFriend(mine: readonly StockCard[], theirs: readonly StockCard[]): TradeMatch {
  const groups = new Map<string, TradeWish>();
  const received = tradableFor(theirs, mine);
  for (const { setCode, game, rarity } of received) {
    const gameKey = albumGameKey(setCode);
    const id = `${rarity}:${gameKey}`;
    const group = groups.get(id) ?? { gameKey, game: game ?? "Autres cartes", rarity, count: 0 };
    groups.set(id, { ...group, count: group.count + 1 });
  }
  const wanted = tradableFor(mine, theirs);
  const wantedRarities = new Set(wanted.map((card) => card.rarity));
  return {
    wishes: [...groups.values()].sort((a, b) => rarityRank(b.rarity) - rarityRank(a.rarity) || a.game.localeCompare(b.game, "fr")),
    wantedCardIds: wanted.map((card) => card.cardId),
    rarities: [...new Set(received.map((card) => card.rarity))].filter((rarity) => wantedRarities.has(rarity)).sort((a, b) => rarityRank(b) - rarityRank(a)),
  };
}

export const TRADE_REPORT_REASONS: Readonly<Record<CardTradeReportReason, string>> = {
  PRESSURE: "Il insiste ou me met la pression",
  UNFAIR: "Échange malhonnête",
  OTHER: "Autre raison",
};

export const TRADE_STATUS_LABELS: Readonly<Record<CardTradeStatus | "EXPIRED", string>> = {
  PENDING: "En attente", ACCEPTED: "Acceptée", DECLINED: "Refusée", CANCELLED: "Annulée", EXPIRED: "Expirée",
};
