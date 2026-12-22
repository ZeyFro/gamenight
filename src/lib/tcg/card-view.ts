import type { CardRarity } from "@prisma/client";
import { isExclusiveCard } from "@/lib/tcg/duplicate-rules";

/**
 * Lecteur UNIQUE de `Card.metadata` pour l'affichage. Format écrit par `scripts/import-cards-lib.mjs` : `number`, `game`, `image`,
 * `imageAlt`, et seulement si utile `quote` et `exclusive`. Tolérant : une clé absente ou mal typée donne `null`, jamais une erreur.
 * Le JSON brut ne sort jamais vers le client : seulement les champs ci-dessous.
 */

export interface CardFace {
  /** Chemin public `/cartes/<jeu>/<fichier>.webp` (même règle que l'import), sinon `null`. */
  image: string | null;
  imageAlt: string | null;
  quote: string | null;
  /** Numéro de collection. */
  number: number | null;
  /** Nom du jeu. */
  game: string | null;
  exclusive: boolean;
}

export interface CardView extends Omit<CardFace, "imageAlt"> {
  cardId: string;
  code: string;
  name: string;
  rarity: CardRarity;
  setCode: string;
  /** Texte alternatif ; à défaut, le nom de la carte. */
  imageAlt: string;
}

const IMAGE_PATH = /^\/cartes\/[a-z0-9-]+\/[a-z0-9-]+\.webp$/;

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

export function readCardFace(metadata: unknown): CardFace {
  const data = (typeof metadata === "object" && metadata !== null && !Array.isArray(metadata) ? metadata : {}) as Record<string, unknown>;
  const image = text(data.image);
  return {
    image: image !== null && IMAGE_PATH.test(image) ? image : null,
    imageAlt: text(data.imageAlt),
    quote: text(data.quote),
    number: Number.isSafeInteger(data.number) && (data.number as number) > 0 ? (data.number as number) : null,
    game: text(data.game),
    exclusive: isExclusiveCard(metadata),
  };
}

/** Colonnes de `Card` à lire pour `toCardView`. */
export const CARD_VIEW_SELECT = { id: true, code: true, name: true, rarity: true, setCode: true, metadata: true } as const;

export function toCardView(card: { id: string; code: string; name: string; rarity: CardRarity; setCode: string; metadata: unknown }): CardView {
  const face = readCardFace(card.metadata);
  return { cardId: card.id, code: card.code, name: card.name, rarity: card.rarity, setCode: card.setCode, ...face, imageAlt: face.imageAlt ?? card.name };
}
