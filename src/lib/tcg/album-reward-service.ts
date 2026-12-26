import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import type { BadgeCriteria } from "@/lib/badges";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { lockCommunityProgress } from "@/lib/member-stats";
import { PROFILE_COSMETICS, ruleSatisfied, type EarnProgress, type ProfileCosmetic } from "@/lib/profile-cosmetics";
import { completeGameKeys } from "@/lib/tcg/album-game-rules";
import { countCatalogue } from "@/lib/tcg/catalogue-counts";
import { isTcgUsagesActive } from "@/lib/tcg/config";
import { isReadOnlyMode } from "@/lib/read-only";

/**
 * Récompense d'un jeu complété à 100 % (exclusives comprises, même décompte que l'album affiché) : badge, titre et aura, une seule fois par
 * membre et par communauté. Sans effet tant que `TCG_ENABLED` ET `TCG_USAGES_ENABLED` ne sont pas allumés.
 *
 * État, sans table nouvelle :
 *  - un MARQUEUR par jeu complété (`ProfileEntitlement`, clé `tcg-album:<jeu>`, source EARNED), hors du catalogue des cosmétiques donc
 *    jamais équipable. Il reste : ni une carte ajoutée au jeu, ni un recyclage ne le retire ;
 *  - le titre et l'aura (`ProfileEntitlement`) et le badge (`UserBadge`), dus selon le NOMBRE de marqueurs.
 * Rejouable : chaque passage donne seulement ce qui manque, y compris une récompense créée après coup.
 *
 * AJOUTER UN COSMÉTIQUE : une entrée dans `PROFILE_COSMETICS` avec
 * `acquisition: earned({ type: "completedAlbums", min: 1 }, "…")`. Rien à changer ici : les membres qui ont déjà complété un jeu la
 * reçoivent au passage suivant (album, personnalisation du profil ou prochaine carte).
 *
 * Aucune annonce Discord, aucun MP, aucune notification et aucune XP : le badge est écrit directement, sans `unlockBadge`.
 */

const TX_OPTIONS = { timeout: 15_000, maxWait: 10_000 };

const ALBUM_CRITERIA_TYPE = "ALBUMS_COMPLETED" satisfies BadgeCriteria["type"];
/** Badges dont le critère est un nombre de jeux complétés, désactivés compris. */
export const ALBUM_BADGE_WHERE = { criteria: { path: ["type"], equals: ALBUM_CRITERIA_TYPE } } satisfies Prisma.BadgeWhereInput;

const MARKER_PREFIX = "tcg-album:";
/** `ProfileEntitlement.key` : 64 caractères au plus, alors qu'un `setCode` peut en compter 80. */
const KEY_MAX_LENGTH = 64;

export function albumMarkerKey(gameKey: string): string {
  const key = MARKER_PREFIX + gameKey;
  return key.length <= KEY_MAX_LENGTH ? key : `${MARKER_PREFIX}sha256:${createHash("sha256").update(gameKey).digest("hex").slice(0, 40)}`;
}

export function isAlbumReward({ acquisition }: Pick<ProfileCosmetic, "acquisition">): boolean {
  return acquisition.mode === "EARNED" && acquisition.rule.type === "completedAlbums";
}

/** Récompense d'album alors que l'album est fermé : à ne pas annoncer. */
export function isClosedAlbumReward(item: Pick<ProfileCosmetic, "acquisition">): boolean {
  return isAlbumReward(item) && !isTcgUsagesActive();
}

function earnedCosmeticKeys(completedAlbums: number): string[] {
  const progress: EarnProgress = { floors: 0, grade: "Régulier", seasonsCompleted: 0, tournamentWins: 0, challengesValidated: 0, completedAlbums };
  return PROFILE_COSMETICS.flatMap((item) => (isAlbumReward(item) && item.acquisition.mode === "EARNED" && ruleSatisfied(item.acquisition.rule, progress) ? [item.id] : []));
}

/** Donne au membre les récompenses d'album dues et manquantes. Trois lectures, et une transaction seulement s'il y a quelque chose à écrire. */
export async function syncAlbumRewards(userId: string, communityId: string, now: Date = new Date()): Promise<void> {
  if (!isTcgUsagesActive()) return;
  const scopedDb = scopedTransactionPrisma(prisma, { communityIds: [communityId], includesDefault: false });
  const [catalogue, entitlements, badges] = await Promise.all([
    countCatalogue(prisma, { userId, communityId }),
    scopedDb.profileEntitlement.findMany({ where: { communityId, userId, source: "EARNED" }, select: { key: true } }),
    scopedDb.badge.findMany({ where: { active: true, ...ALBUM_BADGE_WHERE }, select: { id: true, criteria: true } }),
  ]);
  const held = new Set(entitlements.map((row) => row.key));
  const markers = new Set([...held].filter((key) => key.startsWith(MARKER_PREFIX)));
  for (const gameKey of completeGameKeys(catalogue)) markers.add(albumMarkerKey(gameKey));
  if (markers.size === 0) return;

  // Une ligne révoquée par un administrateur existe toujours : elle n'est ni recréée ni réactivée.
  const keys = [...markers, ...earnedCosmeticKeys(markers.size)].filter((key) => !held.has(key)).sort();
  const dueBadgeIds = badges.filter((badge) => (badge.criteria as unknown as BadgeCriteria).count <= markers.size).map((badge) => badge.id);
  const unlocked = new Set((await scopedDb.userBadge.findMany({ where: { communityId, userId, badgeId: { in: dueBadgeIds } }, select: { badgeId: true } })).map((row) => row.badgeId));
  const badgeIds = dueBadgeIds.filter((id) => !unlocked.has(id)).sort();
  if (keys.length === 0 && badgeIds.length === 0) return;

  // Même premier verrou que les autres services ; les clés uniques, écrites dans un ordre fixe, départagent deux passages simultanés.
  await prisma.$transaction(async (tx) => {
    if (!(await lockCommunityProgress(tx, communityId, userId))) return;
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    await scopedDb.profileEntitlement.createMany({
      data: keys.map((key) => ({ communityId, userId, key, source: "EARNED" as const, reason: "album complet", startsAt: now })),
      skipDuplicates: true,
    });
    await scopedDb.userBadge.createMany({ data: badgeIds.map((badgeId) => ({ communityId, userId, badgeId })), skipDuplicates: true });
  }, TX_OPTIONS);
}

/**
 * À appeler APRÈS la transaction qui a donné une carte, et avant d'afficher les récompenses : une panne est journalisée et ne fait
 * jamais échouer l'appelant. Ce qui manque est rattrapé au passage suivant. Une page passe SON `now` : un droit daté d'après n'y serait
 * pas encore actif.
 */
export async function trySyncAlbumRewards(hook: string, userId: string, communityId: string, now: Date = new Date()): Promise<void> {
  if (isReadOnlyMode()) return;
  try {
    await syncAlbumRewards(userId, communityId, now);
  } catch (error) {
    logger.error("tcg-album-reward", error, { hook });
  }
}
