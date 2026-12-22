"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { GameSource, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getActiveScopedPrisma } from "@/lib/community-scoped-client";
import { communityMemberUserWhere } from "@/lib/community-isolation";
import { writeCommunityIdForUser } from "@/lib/community-stats";
import { getCurrentUser } from "@/lib/current-user";
import { checkRateLimit } from "@/lib/rate-limit";
import { wallClockNow } from "@/lib/wallclock";
import { ensureMissionsDrawn, trackMissionProgress } from "@/lib/missions/hooks";
import {
  proposeWishlistGameSchema,
  voteWishlistSchema,
  VALIDATION_ERROR_KEY,
} from "@/lib/validations";
import { RATE_LIMIT_ERROR_KEY } from "@/lib/rate-limit";
import { parseWishlistPurchasePlanInput } from "@/lib/wishlist-purchase-plan";

/** Même contrat que `ToggleVoteResult` (src/app/sessions/actions.ts) — mise à jour optimiste côté client, défaite si `ok: false`. */
export interface VoteWishlistResult {
  ok: boolean;
  error?: string;
}

/**
 * Fix (Sprint 5 suite) — propose un jeu à la wishlist depuis un résultat
 * de recherche IGDB (le but est de pouvoir proposer un jeu que PERSONNE
 * ne possède encore, ex. un jeu pas encore sorti — un simple select sur
 * la biblio du groupe ne le permettait pas). Upsert par `igdbId`, même
 * logique que `addManualGame` (src/app/actions.ts) : si le jeu existe
 * déjà en base (import Steam matché, ajout manuel antérieur…), on
 * l'attache directement plutôt que de dupliquer la ligne `Game`.
 *
 * `@@unique([gameId])` sur `GameWishlist` empêche les doublons de
 * proposition (un jeu déjà présent redirige simplement vers sa carte
 * existante plutôt que d'échouer, cf. `catch` ci-dessous ; toute autre
 * erreur remonte). Seule une entrée réellement créée compte pour la mission
 * « proposer un jeu ». Si un membre
 * du groupe possède déjà ce jeu, l'entrée est immédiatement marquée
 * achetée (le check normal, `checkWishlistPurchases`, ne tourne qu'aux
 * imports Steam SUIVANTS).
 */
export async function proposeWishlistGameAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!checkRateLimit(user.id, "proposeWishlistGame")) {
    redirect(`/wishlist?error=${VALIDATION_ERROR_KEY}`);
  }

  const input = proposeWishlistGameSchema.safeParse({
    igdbId: String(formData.get("igdbId") ?? ""),
    name: String(formData.get("name") ?? ""),
    coverUrl: String(formData.get("coverUrl") ?? ""),
    reason: String(formData.get("reason") ?? ""),
  });
  if (!input.success) redirect(`/wishlist?error=${VALIDATION_ERROR_KEY}`);
  const { name, coverUrl, reason } = input.data;
  const igdbId = Number(input.data.igdbId);

  // Multi-communautés (PR9) : la proposition appartient à la communauté active ; sans
  // communauté (isolation allumée), elle est refusée.
  const communityId = await writeCommunityIdForUser(user.id);
  if (communityId === null) redirect(`/wishlist?error=${VALIDATION_ERROR_KEY}`);

  const game = await prisma.game.upsert({
    where: { igdbId },
    update: {},
    create: {
      name,
      coverUrl: coverUrl || null,
      source: GameSource.IGDB,
      igdbId,
      minPlayers: 2,
      addedById: user.id,
    },
  });

  const existingOwner = await prisma.userGame.findFirst({
    where: { gameId: game.id, owned: true, user: await communityMemberUserWhere(communityId) },
    select: { userId: true },
  });

  const scopedDb = await getActiveScopedPrisma(user.id);
  let created = true;
  try {
    await scopedDb.gameWishlist.create({
      data: {
        communityId,
        gameId: game.id,
        proposedById: user.id,
        reason: reason || null,
        purchasedById: existingOwner?.userId ?? null,
        purchasedAt: existingOwner ? wallClockNow() : null,
      },
    });
  } catch (error) {
    // Contrainte unique (déjà proposé) : la carte existe déjà, rien à faire. Toute autre erreur remonte.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
    created = false;
  }
  if (created) await trackMissionProgress("wishlist-proposed", user.id, communityId, "WISHLIST_PROPOSED", 1);

  revalidatePath("/wishlist");
  redirect("/wishlist");
}

/**
 * Vote "Intéressé 👍" / "Pas pour moi 👎" — revote = remplace le vote
 * existant. Création et modification sont distinguées de façon atomique
 * (`createMany` + `skipDuplicates` sur la clé unique) : seul un vote CRÉÉ, 👍 ou
 * 👎, compte pour la mission « voter pour des jeux de la wishlist ». Renvoie un résultat (Sprint 5 suite, I2) : le bouton
 * fait une mise à jour optimiste avant d'appeler cette action, elle doit
 * pouvoir la défaire si la requête est refusée (même pattern que
 * `toggleVote`/`VoteButton`).
 */
export async function voteWishlistAction(formData: FormData): Promise<VoteWishlistResult> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!checkRateLimit(user.id, "voteWishlist")) {
    return { ok: false, error: RATE_LIMIT_ERROR_KEY };
  }

  const input = voteWishlistSchema.safeParse({
    wishlistId: String(formData.get("wishlistId") ?? ""),
    interested: String(formData.get("interested") ?? ""),
  });
  if (!input.success) return { ok: true };
  const { wishlistId, interested } = input.data;

  const scopedDb = await getActiveScopedPrisma(user.id);
  const wishlist = await scopedDb.gameWishlist.findUnique({
    where: { id: wishlistId },
    select: { id: true, communityId: true },
  });
  if (!wishlist) return { ok: true };

  // Tirage AVANT le vote : il retire un jeu « sans vote », la mission ne serait plus proposée à qui il n'en restait que deux.
  const now = new Date();
  await ensureMissionsDrawn("wishlist-vote-draw", user.id, wishlist.communityId, now);

  const vote = { interested: interested === "true" };
  const { count } = await prisma.gameWishlistVote.createMany({
    data: [{ wishlistId, userId: user.id, ...vote }],
    skipDuplicates: true,
  });
  if (count === 1) {
    await trackMissionProgress("wishlist-voted", user.id, wishlist.communityId, "WISHLIST_VOTED", 1, now);
  } else {
    await prisma.gameWishlistVote.update({ where: { wishlistId_userId: { wishlistId, userId: user.id } }, data: vote });
  }

  revalidatePath("/wishlist");
  return { ok: true };
}

export async function saveWishlistPurchasePlanAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!checkRateLimit(user.id, "saveWishlistPurchasePlan")) redirect("/wishlist?plan=rate_limited");

  const wishlistId = String(formData.get("wishlistId") ?? "");
  const plan = parseWishlistPurchasePlanInput(formData.get("targetDate"), formData.get("note"));
  if (!wishlistId || !plan) redirect("/wishlist?plan=invalid");

  const scopedDb = await getActiveScopedPrisma(user.id);
  const wishlist = await scopedDb.gameWishlist.findUnique({
    where: { id: wishlistId },
    select: {
      id: true,
      proposedById: true,
      purchasedById: true,
      community: { select: { groupPurchasePlansEnabled: true } },
    },
  });
  if (!wishlist || !wishlist.community.groupPurchasePlansEnabled || wishlist.purchasedById) {
    redirect("/wishlist?plan=unavailable");
  }
  if (wishlist.proposedById !== user.id) redirect("/wishlist?plan=forbidden");

  const updated = await scopedDb.gameWishlist.updateMany({
    where: {
      id: wishlist.id,
      proposedById: user.id,
      purchasedById: null,
      community: { is: { groupPurchasePlansEnabled: true } },
    },
    data: { groupPurchaseTargetDate: plan.targetDate, groupPurchaseNote: plan.note },
  });
  if (updated.count !== 1) redirect("/wishlist?plan=unavailable");
  revalidatePath("/wishlist");
  redirect("/wishlist?plan=saved");
}
