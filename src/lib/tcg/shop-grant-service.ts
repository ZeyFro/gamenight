import type { CardRarity, Prisma } from "@prisma/client";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { lockCommunityProgress } from "@/lib/member-stats";
import { creditBoosterInTx } from "@/lib/tcg/booster-service";
import { isTcgEnabled } from "@/lib/tcg/config";
import { isExclusiveCard } from "@/lib/tcg/duplicate-rules";

/**
 * V03 / T04 : octrois de la boutique tournante, à appeler DANS la transaction d'achat de l'appelant (contrat : docs/CARTES_OCTROI_BOUTIQUE.md).
 *
 * Ces fonctions n'ouvrent aucune transaction, ne débitent rien, ne déclenchent aucune mission et n'avalent aucune erreur.
 *
 * L'APPELANT DOIT LEVER UNE ERREUR pour tout statut autre que `granted` : un simple `return` dans `$transaction` VALIDE la
 * transaction, donc le débit d'XP, et le joueur paierait sans rien recevoir.
 *
 * Verrous, dans l'ordre de tout le TCG : `lockCommunityProgress`, puis la ligne `CommunityMemberStats` du membre (`FOR UPDATE`).
 * PostgreSQL laisse une transaction reprendre un verrou qu'elle tient déjà : l'appelant peut les avoir pris avant.
 */

type Tx = Prisma.TransactionClient;

export interface ShopGrantInput {
  communityId: string;
  userId: string;
  /** Identifiant stable de l'achat (1 à 120 caractères), par exemple `shop-offer:<semaine>:<article>` : un seul octroi par valeur. */
  sourceId: string;
}

export interface GrantBoosterInput extends ShopGrantInput {
  /** Instant de l'achat (jour Paris du registre). Par défaut : maintenant. */
  now?: Date;
}

export interface GrantCardInput extends ShopGrantInput {
  /** `Card.code` : clé stable du catalogue, la même dans toutes les bases (l'`id` est généré à l'import). */
  cardCode: string;
}

export type ShopGrantRefusal = { status: "tcg_disabled" } | { status: "not_active_member" };

export type GrantBoosterResult =
  | { status: "granted"; boosters: number }
  | { status: "already_granted" }
  | ShopGrantRefusal;

export interface GrantedCard {
  cardId: string;
  code: string;
  name: string;
  rarity: CardRarity;
}

export type GrantCardResult =
  /** `quantity` : exemplaires possédés après l'octroi (1 = première copie). */
  | { status: "granted"; card: GrantedCard; quantity: number }
  | { status: "already_granted" }
  /** Ce `sourceId` a déjà donné une AUTRE carte (`grantedCode`) : rien n'est donné. Anomalie de l'appelant, à ne pas confondre avec un rejeu. */
  | { status: "source_conflict"; grantedCode: string }
  | { status: "card_unknown" }
  | { status: "card_inactive" }
  | { status: "card_exclusive" }
  | ShopGrantRefusal;

const SOURCE_ID_MAX_LENGTH = 120;

/** Contrôles communs, avant toute écriture, puis verrou de la ligne du membre. `null` = octroi possible. */
async function prepareGrant(tx: Tx, { communityId, userId, sourceId }: ShopGrantInput): Promise<ShopGrantRefusal | null> {
  // Un identifiant vide rendrait tous les achats du membre identiques : erreur de programmation, jamais un statut métier.
  if (sourceId.trim().length === 0 || sourceId.length > SOURCE_ID_MAX_LENGTH) {
    throw new Error(`sourceId d'octroi invalide : 1 à ${SOURCE_ID_MAX_LENGTH} caractères attendus.`);
  }
  if (!isTcgEnabled()) return { status: "tcg_disabled" };
  if (!(await lockCommunityProgress(tx, communityId, userId))) return { status: "not_active_member" };
  const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
  await scopedDb.communityMemberStats.createMany({ data: [{ communityId, userId }], skipDuplicates: true });
  await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${communityId} AND "userId" = ${userId} FOR UPDATE`;
  return null;
}

/**
 * Crédite 1 booster acheté dans la boutique tournante. Source `SHOP_ROTATION` : hors du plafond d'achats quotidien, qui ne compte
 * que `XP_PURCHASE`.
 */
export async function grantBoosterInTx(tx: Tx, input: GrantBoosterInput): Promise<GrantBoosterResult> {
  const refusal = await prepareGrant(tx, input);
  if (refusal) return refusal;
  const { communityId, userId, sourceId, now = new Date() } = input;
  if (!(await creditBoosterInTx(tx, communityId, userId, "SHOP_ROTATION", sourceId, now))) return { status: "already_granted" };
  const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
  const balance = await scopedDb.boosterBalance.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } }, select: { count: true } });
  return { status: "granted", boosters: balance.count };
}

/**
 * Donne 1 exemplaire d'une carte précise (« carte de la semaine »), toutes raretés permises. Une carte exclusive est REFUSÉE : le
 * cahier (T04) les réserve aux exploits et aux étages de la Tour.
 */
export async function grantCardInTx(tx: Tx, input: GrantCardInput): Promise<GrantCardResult> {
  const refusal = await prepareGrant(tx, input);
  if (refusal) return refusal;
  const { communityId, userId, sourceId, cardCode } = input;
  const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });

  // Le rejeu passe avant l'état de la carte : un octroi déjà fait le reste, même si la carte a été désactivée depuis.
  const previous = await scopedDb.cardGrantLedger.findUnique({
    where: { communityId_userId_source_sourceId: { communityId, userId, source: "SHOP_ROTATION", sourceId } },
    select: { card: { select: { code: true } } },
  });
  if (previous) {
    return previous.card.code === cardCode ? { status: "already_granted" } : { status: "source_conflict", grantedCode: previous.card.code };
  }

  const card = await tx.card.findUnique({ where: { code: cardCode }, select: { id: true, code: true, name: true, rarity: true, active: true, metadata: true } });
  if (!card) return { status: "card_unknown" };
  if (!card.active) return { status: "card_inactive" };
  if (isExclusiveCard(card.metadata)) return { status: "card_exclusive" };

  // `create` et non `skipDuplicates` : sous le verrou du membre un doublon est impossible ; s'il survenait, l'UNIQUE annule tout l'achat.
  await scopedDb.cardGrantLedger.create({ data: { communityId, userId, cardId: card.id, source: "SHOP_ROTATION", sourceId } });
  const { quantity } = await scopedDb.cardInventory.upsert({
    where: { communityId_userId_cardId: { communityId, userId, cardId: card.id } },
    create: { communityId, userId, cardId: card.id, quantity: 1 },
    update: { quantity: { increment: 1 } },
    select: { quantity: true },
  });
  return { status: "granted", card: { cardId: card.id, code: card.code, name: card.name, rarity: card.rarity }, quantity };
}
