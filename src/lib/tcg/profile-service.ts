import type { CardRarity, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { statsCommunityIdForSession } from "@/lib/community-stats";
import { canProgressInCommunity, lockCommunityProgress } from "@/lib/member-stats";
import { isProfileVisibilityEnabled } from "@/lib/profile-visibility";
import { isTcgUsagesActive } from "@/lib/tcg/config";
import { SHOWCASE_CARDS_MAX, resolveAvatar, resolveShowcase, validateShowcaseCards } from "@/lib/tcg/profile-rules";

/**
 * T06, PR 2 : carte d'AVATAR et cartes de VITRINE du profil. Backend seul (aucune page). Sans effet (refus ou résultat vide
 * explicite) tant que `TCG_ENABLED` ET `TCG_USAGES_ENABLED` ne sont pas allumés. Stockage : deux colonnes de `ProfileCustomization`
 * (`avatarCardId`, `showcaseCardIds`), une ligne par (communauté, joueur) : le choix est propre à chaque communauté, comme l'inventaire.
 *
 * Écriture : la possession (quantité > 0) et l'état actif de chaque carte sont revérifiés CÔTÉ SERVEUR dans la transaction, sous le
 * même verrou de membre (`FOR UPDATE` sur ses stats) que les autres services TCG. Une carte choisie ne peut pas être perdue par
 * recyclage ou échange (on garde toujours `KEPT_COPIES` = 1 exemplaire) ; seule une désactivation du catalogue la rend invalide.
 *
 * Lecture : `getProfileCards` ne renvoie JAMAIS l'inventaire complet ni les quantités, seulement les cartes choisies ET encore valides.
 * Carte désactivée ou plus possédée = repli propre (avatar `null` = avatar Discord, carte absente de la vitrine), jamais d'erreur.
 */

const TX_OPTIONS = { timeout: 15_000, maxWait: 10_000 };

const NOT_OPEN = "Les usages des cartes ne sont pas encore ouverts.";
const NOT_MEMBER = "Tu dois être membre actif de la communauté pour personnaliser ton profil avec une carte.";
const NOT_OWNED = "Tu ne possèdes pas cette carte (ou elle n'est plus au catalogue).";

export type ProfileCardResult<T> = ({ ok: true } & T) | { ok: false; error: string };

type Tx = Prisma.TransactionClient;

function scoped(tx: Tx, communityId: string) {
  return scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
}

/** Verrou de membre, identique à celui des autres services TCG : sérialise ses écritures de cartes et vérifie qu'il est ACTIF. */
async function lockMember(tx: Tx, communityId: string, userId: string): Promise<boolean> {
  if (!(await lockCommunityProgress(tx, communityId, userId))) return false;
  const scopedDb = scoped(tx, communityId);
  await scopedDb.communityMemberStats.createMany({ data: [{ communityId, userId }], skipDuplicates: true });
  await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${communityId} AND "userId" = ${userId} FOR UPDATE`;
  return true;
}

/** Parmi `cardIds`, ceux que le joueur possède (quantité > 0) ET dont la carte est active. */
async function validCardIds(tx: Tx, communityId: string, userId: string, cardIds: readonly string[]): Promise<Set<string>> {
  if (cardIds.length === 0) return new Set();
  const scopedDb = scoped(tx, communityId);
  const rows = await scopedDb.cardInventory.findMany({
    where: { communityId, userId, cardId: { in: [...cardIds] }, quantity: { gt: 0 }, card: { active: true } },
    select: { cardId: true },
  });
  return new Set(rows.map((row) => row.cardId));
}

async function saveChoice(tx: Tx, communityId: string, userId: string, data: { avatarCardId?: string | null; showcaseCardIds?: string[] }) {
  const scopedDb = scoped(tx, communityId);
  await scopedDb.profileCustomization.upsert({
    where: { communityId_userId: { communityId, userId } },
    create: { communityId, userId, ...data },
    update: data,
  });
}

/** Choisit UNE carte possédée (et active) comme avatar de profil. */
export async function setAvatarCard(userId: string, communityId: string | null, cardId: string): Promise<ProfileCardResult<{ avatarCardId: string }>> {
  if (!isTcgUsagesActive()) return { ok: false, error: NOT_OPEN };
  if (typeof cardId !== "string" || cardId.length === 0) return { ok: false, error: NOT_OWNED };
  const id = await statsCommunityIdForSession(communityId);
  return prisma.$transaction(async (tx) => {
    if (!(await lockMember(tx, id, userId))) return { ok: false as const, error: NOT_MEMBER };
    if (!(await validCardIds(tx, id, userId, [cardId])).has(cardId)) return { ok: false as const, error: NOT_OWNED };
    await saveChoice(tx, id, userId, { avatarCardId: cardId });
    return { ok: true as const, avatarCardId: cardId };
  }, TX_OPTIONS);
}

/** Retire la carte d'avatar (retour à l'avatar Discord). Sans carte choisie, ne fait rien. Permis même si la carte n'est plus valide. */
export async function clearAvatarCard(userId: string, communityId: string | null): Promise<ProfileCardResult<object>> {
  if (!isTcgUsagesActive()) return { ok: false, error: NOT_OPEN };
  const id = await statsCommunityIdForSession(communityId);
  return prisma.$transaction(async (tx) => {
    if (!(await lockMember(tx, id, userId))) return { ok: false as const, error: NOT_MEMBER };
    const scopedDb = scoped(tx, id);
    await scopedDb.profileCustomization.updateMany({ where: { communityId: id, userId }, data: { avatarCardId: null } });
    return { ok: true as const };
  }, TX_OPTIONS);
}

/** Remplace la vitrine de cartes : 0 à 3 cartes possédées (et actives), ordre conservé, sans doublon. Liste vide = vitrine vidée. */
export async function setShowcase(userId: string, communityId: string | null, cardIds: readonly string[]): Promise<ProfileCardResult<{ showcaseCardIds: string[] }>> {
  if (!isTcgUsagesActive()) return { ok: false, error: NOT_OPEN };
  const check = validateShowcaseCards(cardIds);
  if (check === "too_many") return { ok: false, error: `La vitrine accepte ${SHOWCASE_CARDS_MAX} cartes au plus.` };
  if (check === "duplicate") return { ok: false, error: "Une même carte ne peut figurer qu'une fois en vitrine." };
  if (check === "invalid") return { ok: false, error: NOT_OWNED };
  const id = await statsCommunityIdForSession(communityId);
  const chosen = [...cardIds];
  return prisma.$transaction(async (tx) => {
    if (!(await lockMember(tx, id, userId))) return { ok: false as const, error: NOT_MEMBER };
    const valid = await validCardIds(tx, id, userId, chosen);
    if (chosen.some((cardId) => !valid.has(cardId))) return { ok: false as const, error: NOT_OWNED };
    await saveChoice(tx, id, userId, { showcaseCardIds: chosen });
    return { ok: true as const, showcaseCardIds: chosen };
  }, TX_OPTIONS);
}

export interface ProfileCard {
  cardId: string;
  code: string;
  name: string;
  rarity: CardRarity;
  setCode: string;
  metadata: unknown;
}

export type ProfileCardsState =
  /** `TCG_ENABLED` ou `TCG_USAGES_ENABLED` éteint. */
  | "disabled"
  /** Le lecteur ou le joueur observé n'est pas membre ACTIF de la communauté : rien n'est lu ni montré. */
  | "not_member"
  /** Le joueur observé a masqué son profil (`PROFILE_VISIBILITY_ENABLED`) : rien n'est montré à un autre membre. */
  | "hidden"
  | "ok";

export interface ProfileCards {
  state: ProfileCardsState;
  /** Carte d'avatar valide, ou `null` (= afficher l'avatar Discord). */
  avatar: ProfileCard | null;
  /** Vitrine valide, dans l'ordre choisi (0 à 3 cartes). Vide tant que le joueur n'a rien choisi. */
  showcase: ProfileCard[];
}

function emptyCards(state: ProfileCardsState): ProfileCards {
  return { state, avatar: null, showcase: [] };
}

/**
 * Cartes à montrer sur le profil de `targetUserId`, vues par `viewerId`. Visibilité : membres ACTIFS de la communauté seulement
 * (lecteur ET joueur observé) ; un profil masqué (`PROFILE_VISIBILITY_ENABLED`) n'est montré qu'à son propriétaire. Aucune quantité,
 * aucun inventaire : seulement les cartes choisies qui sont encore valides.
 */
export async function getProfileCards(viewerId: string, targetUserId: string, communityId: string | null): Promise<ProfileCards> {
  if (!isTcgUsagesActive()) return emptyCards("disabled");
  const id = await statsCommunityIdForSession(communityId);
  if (!(await canProgressInCommunity(viewerId, id)) || !(await canProgressInCommunity(targetUserId, id))) return emptyCards("not_member");
  if (viewerId !== targetUserId && isProfileVisibilityEnabled()) {
    const row = await prisma.userProfileVisibility.findUnique({ where: { userId: targetUserId }, select: { visibility: true } });
    if (row?.visibility === "HIDDEN") return emptyCards("hidden");
  }
  return prisma.$transaction(async (tx) => {
    const scopedDb = scoped(tx, id);
    const row = await scopedDb.profileCustomization.findUnique({
      where: { communityId_userId: { communityId: id, userId: targetUserId } },
      select: { avatarCardId: true, showcaseCardIds: true },
    });
    const chosenShowcase = row?.showcaseCardIds ?? [];
    const chosen = [...new Set([...(row?.avatarCardId ? [row.avatarCardId] : []), ...chosenShowcase])];
    if (chosen.length === 0) return emptyCards("ok");
    const valid = await validCardIds(tx, id, targetUserId, chosen);
    const cards = await tx.card.findMany({ where: { id: { in: [...valid] } } });
    const byId = new Map<string, ProfileCard>(cards.map((card) => [card.id, {
      cardId: card.id, code: card.code, name: card.name, rarity: card.rarity, setCode: card.setCode, metadata: card.metadata,
    }]));
    const avatarId = resolveAvatar(row?.avatarCardId, valid);
    return {
      state: "ok",
      avatar: avatarId ? byId.get(avatarId) ?? null : null,
      showcase: resolveShowcase(chosenShowcase, valid).map((cardId) => byId.get(cardId)).filter((card): card is ProfileCard => card !== undefined),
    } satisfies ProfileCards;
  });
}
