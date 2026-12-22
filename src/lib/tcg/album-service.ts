import type { CardRarity, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { statsCommunityIdForSession } from "@/lib/community-stats";
import { canProgressInCommunity } from "@/lib/member-stats";
import { isTcgUsagesActive } from "@/lib/tcg/config";
import {
  buildAlbumTotals,
  isAlbumRarity,
  normalizeAlbumPaging,
  type AlbumEntry,
  type AlbumTotals,
} from "@/lib/tcg/album-rules";

/**
 * T06, PR 1 : lecture de l'album sur l'inventaire existant (`Card` + `CardInventory`). LECTURE SEULE : aucune écriture, aucune
 * migration, aucune page. Sans effet (résultat vide explicite) tant que `TCG_ENABLED` ET `TCG_USAGES_ENABLED` ne sont pas allumés.
 *
 * Vie privée : `getAlbum` lit UNIQUEMENT l'inventaire du `userId` passé, dans la communauté passée. L'appelant (future page) y met
 * l'identifiant de la SESSION, jamais celui d'un autre joueur. Pour montrer la complétion d'un autre joueur, `getAlbumSummary`
 * ne renvoie que des totaux (jamais la liste des cartes ni les quantités).
 */

type Tx = Prisma.TransactionClient;

function scoped(tx: Tx, communityId: string) {
  return scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
}

export interface AlbumFilters {
  rarity?: CardRarity;
  setCode?: string;
  /** Ne lister que les cartes possédées. */
  ownedOnly?: boolean;
  limit?: number;
  offset?: number;
}

export interface AlbumPage {
  limit: number;
  offset: number;
  /** Nombre de cartes qui correspondent aux filtres (toutes pages confondues). */
  total: number;
  hasMore: boolean;
}

const EMPTY_TOTALS: AlbumTotals = buildAlbumTotals({}, {});

export type AlbumState =
  /** `TCG_ENABLED` ou `TCG_USAGES_ENABLED` éteint. */
  | "disabled"
  /** Pas de membre ACTIF d'une communauté ACTIVE : rien n'est lu. */
  | "not_member"
  | "ok";

export interface Album {
  state: AlbumState;
  enabled: boolean;
  entries: AlbumEntry[];
  page: AlbumPage;
  /** Complétion du joueur sur TOUT le catalogue actif, indépendante des filtres et de la page. */
  totals: AlbumTotals;
}

function emptyAlbum(state: AlbumState, limit: number, offset: number): Album {
  return { state, enabled: state !== "disabled", entries: [], page: { limit, offset, total: 0, hasMore: false }, totals: EMPTY_TOTALS };
}

/** Quantités possédées (> 0) du joueur dans la communauté, avec la rareté et l'état actif de chaque carte. */
async function ownedCards(tx: Tx, communityId: string, userId: string) {
  const scopedDb = scoped(tx, communityId);
  const rows = await scopedDb.cardInventory.findMany({
    where: { communityId, userId, quantity: { gt: 0 } },
    select: { cardId: true, quantity: true, card: { select: { rarity: true, active: true } } },
  });
  return rows;
}

async function computeTotals(tx: Tx, communityId: string, userId: string): Promise<{ totals: AlbumTotals; quantities: Map<string, number> }> {
  const [active, owned] = await Promise.all([
    tx.card.groupBy({ by: ["rarity"], where: { active: true }, _count: { _all: true } }),
    ownedCards(tx, communityId, userId),
  ]);
  const activeByRarity: Partial<Record<CardRarity, number>> = {};
  for (const row of active) activeByRarity[row.rarity] = row._count._all;
  const ownedActiveByRarity: Partial<Record<CardRarity, number>> = {};
  const quantities = new Map<string, number>();
  for (const row of owned) {
    quantities.set(row.cardId, row.quantity);
    if (row.card.active) ownedActiveByRarity[row.card.rarity] = (ownedActiveByRarity[row.card.rarity] ?? 0) + 1;
  }
  return { totals: buildAlbumTotals(activeByRarity, ownedActiveByRarity), quantities };
}

/**
 * Album du joueur : cartes ACTIVES du catalogue (plus les cartes désactivées qu'il POSSÈDE), avec la quantité possédée (0 = non
 * possédée), triées par rareté croissante puis code, paginées (60 par défaut, 200 au plus). Les totaux couvrent tout le catalogue
 * actif, quels que soient les filtres. Groupement par rareté : `groupAlbumByRarity` (album-rules.ts).
 */
export async function getAlbum(userId: string, communityId: string | null, filters: AlbumFilters = {}): Promise<Album> {
  const { limit, offset } = normalizeAlbumPaging(filters.limit, filters.offset);
  if (!isTcgUsagesActive()) return emptyAlbum("disabled", limit, offset);
  const id = await statsCommunityIdForSession(communityId);
  if (!(await canProgressInCommunity(userId, id))) return emptyAlbum("not_member", limit, offset);
  // Une rareté inconnue ne doit pas devenir « pas de filtre » : résultat vide plutôt que le catalogue entier.
  const rarityFilter = filters.rarity === undefined ? undefined : isAlbumRarity(filters.rarity) ? filters.rarity : null;
  return prisma.$transaction(async (tx) => {
    const { totals, quantities } = await computeTotals(tx, id, userId);
    if (rarityFilter === null) return { state: "ok", enabled: true, entries: [], page: { limit, offset, total: 0, hasMore: false }, totals } satisfies Album;
    const ownedIds = [...quantities.keys()];
    const and: Prisma.CardWhereInput[] = [];
    // Cartes désactivées : affichées seulement si possédées.
    and.push(filters.ownedOnly ? { id: { in: ownedIds } } : { OR: [{ active: true }, { id: { in: ownedIds } }] });
    if (rarityFilter) and.push({ rarity: rarityFilter });
    if (filters.setCode !== undefined) and.push({ setCode: filters.setCode });
    const where: Prisma.CardWhereInput = { AND: and };
    const [cards, total] = await Promise.all([
      // L'enum Postgres suit l'ordre de déclaration (COMMON < RARE < EPIC < LEGENDARY < MYTHIC < SUMMIT) : même ordre que ALBUM_RARITY_ORDER.
      tx.card.findMany({ where, orderBy: [{ rarity: "asc" }, { code: "asc" }], skip: offset, take: limit }),
      tx.card.count({ where }),
    ]);
    const entries: AlbumEntry[] = cards.map((card) => {
      const quantity = quantities.get(card.id) ?? 0;
      return {
        cardId: card.id, code: card.code, name: card.name, rarity: card.rarity, setCode: card.setCode,
        active: card.active, quantity, owned: quantity > 0, metadata: card.metadata,
      };
    });
    return { state: "ok", enabled: true, entries, page: { limit, offset, total, hasMore: offset + entries.length < total }, totals } satisfies Album;
  });
}

export interface AlbumSummary {
  state: AlbumState;
  enabled: boolean;
  totals: AlbumTotals;
}

/**
 * Totaux de complétion SEULEMENT (aucune carte, aucune quantité) : pour la fiche ou le profil d'un joueur. `userId` est le joueur
 * observé. Aucun réglage de visibilité n'existe encore pour cette donnée : une page ne doit l'afficher qu'après la décision de
 * Maxime (PR 2, vitrine du profil) ; ce service ne décide pas de qui a le droit de voir.
 */
export async function getAlbumSummary(userId: string, communityId: string | null): Promise<AlbumSummary> {
  if (!isTcgUsagesActive()) return { state: "disabled", enabled: false, totals: EMPTY_TOTALS };
  const id = await statsCommunityIdForSession(communityId);
  if (!(await canProgressInCommunity(userId, id))) return { state: "not_member", enabled: true, totals: EMPTY_TOTALS };
  const totals = await prisma.$transaction(async (tx) => (await computeTotals(tx, id, userId)).totals);
  return { state: "ok", enabled: true, totals };
}
