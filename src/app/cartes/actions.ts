"use server";

import type { CardRarity } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { runMemberAction, type ActionResult } from "@/lib/session-member";
import { openBooster, purchaseBooster, type OpenedCard } from "@/lib/tcg/booster-service";
import type { CardView } from "@/lib/tcg/card-view";
import { isTcgEnabled, isTcgUsagesActive } from "@/lib/tcg/config";
import type { RecyclableRarity } from "@/lib/tcg/duplicate-rules";
import { craftMissingCard, recycleDuplicates } from "@/lib/tcg/duplicate-service";
import { announceRarePull, rarePullToAnnounce } from "@/lib/tcg/rare-pull-announce";
import { NOT_OWNED_CARD, ownsCard } from "@/lib/tcg/owned-card";
import { clearAvatarCard, setAvatarCard, setShowcase } from "@/lib/tcg/profile-service";
import { consumeCardForXpBoost } from "@/lib/tcg/xp-boost-service";
import { cardInputSchema, craftInputSchema, noInputSchema, recycleInputSchema, showcaseInputSchema } from "@/lib/validations";

/**
 * Actions des cartes (contrat : docs/CARTES_MISSIONS_ECRANS.md). Une server action ne répond qu'à un POST : ne JAMAIS en appeler une
 * pendant un rendu, sinon une simple visite agirait (garde : `src/app/cartes/booster-opening-guard.test.ts`).
 * Chaque écran qui affiche ces données ajoute son propre chemin à revalider.
 */

/** Plusieurs boosters ou doublons traités à la suite : un peu plus que les 10 actions par minute habituelles. */
const BURST_LIMIT = { limit: 20 };

/** Une carte gagnée, recyclée, fabriquée ou consommée change toutes ces pages. */
function refreshCardPages(): void {
  for (const path of ["/cartes", "/cartes/album", "/cartes/atelier"]) revalidatePath(path);
  revalidatePath("/cartes/album/[jeu]", "page");
}

/** Où l'avatar et la vitrine de cartes se choisissent et se voient. */
function refreshProfilePages(): void {
  for (const path of ["/cartes/atelier", "/profil"]) revalidatePath(path);
  revalidatePath("/potes/[id]", "page");
}

/** Ouvrir, recycler et fabriquer font avancer des missions. */
function refreshMissions(result: { ok: boolean }) {
  if (result.ok) revalidatePath("/missions");
}

/** Achète UN booster avec le solde d'XP. Chaque appel réussi est un achat : désactiver le bouton pendant l'attente. */
export async function buyBoosterAction(): Promise<ActionResult<{ boosters: number; xpBalance: number }>> {
  const result = await runMemberAction(
    { name: "tcgBuyBooster", enabled: isTcgEnabled(), schema: noInputSchema, input: undefined },
    ({ userId, communityId }) => purchaseBooster(userId, communityId),
  );
  // Le solde d'XP est affiché sur ces pages (mêmes chemins qu'un achat en boutique).
  if (result.ok) for (const path of ["/", "/profil", "/profil/boutique"]) revalidatePath(path);
  // Même au refus : la page était périmée, son bouton se grise avec la raison.
  revalidatePath("/cartes");
  return result;
}

/** Ouvre UN booster. Seul point d'entrée de l'ouverture. Les cartes sont déjà acquises quand la réponse arrive. */
export async function openBoosterAction(): Promise<ActionResult<{ cards: OpenedCard[]; boostersLeft: number }>> {
  const result = await runMemberAction(
    { name: "tcgOpenBooster", enabled: isTcgEnabled(), schema: noInputSchema, input: undefined, rateLimit: BURST_LIMIT },
    async ({ userId, communityId }) => {
      const opened = await openBooster(userId, communityId);
      const pull = opened.ok ? rarePullToAnnounce(opened.cards) : [];
      if (pull.length > 0) after(() => announceRarePull(userId, communityId, pull));
      return opened;
    },
  );
  if (result.ok) refreshCardPages();
  refreshMissions(result);
  return result;
}

export async function recycleCardAction(
  input: { cardId: string; count?: number },
): Promise<ActionResult<{ recycled: number; fragmentsGained: number; rarity: RecyclableRarity; fragments: number; copiesLeft: number }>> {
  const result = await runMemberAction(
    { name: "tcgRecycle", enabled: isTcgEnabled(), schema: recycleInputSchema, input, rateLimit: BURST_LIMIT },
    async (member, { cardId, count }) => {
      if (!(await ownsCard(member, cardId))) return { ok: false, error: NOT_OWNED_CARD };
      return recycleDuplicates(member.userId, member.communityId, cardId, count);
    },
  );
  if (result.ok) refreshCardPages();
  refreshMissions(result);
  return result;
}

/** Fabrique une carte au hasard parmi celles qui manquent dans un jeu et une rareté. `gameKey` : `AlbumGame.key`. */
export async function craftCardAction(
  input: { gameKey: string; rarity: CardRarity },
): Promise<ActionResult<{ card: CardView; cost: number; fragments: number }>> {
  const result = await runMemberAction(
    { name: "tcgCraft", enabled: isTcgEnabled(), schema: craftInputSchema, input },
    ({ userId, communityId }, request) => craftMissingCard(userId, communityId, request),
  );
  if (result.ok) refreshCardPages();
  refreshMissions(result);
  return result;
}

export async function setAvatarCardAction(input: { cardId: string }): Promise<ActionResult<{ avatarCardId: string }>> {
  const result = await runMemberAction(
    { name: "tcgProfileCards", enabled: isTcgUsagesActive(), schema: cardInputSchema, input },
    ({ userId, communityId }, { cardId }) => setAvatarCard(userId, communityId, cardId),
  );
  if (result.ok) refreshProfilePages();
  return result;
}

/** Retour à l'avatar Discord. */
export async function clearAvatarCardAction(): Promise<ActionResult<object>> {
  const result = await runMemberAction(
    { name: "tcgProfileCards", enabled: isTcgUsagesActive(), schema: noInputSchema, input: undefined },
    ({ userId, communityId }) => clearAvatarCard(userId, communityId),
  );
  if (result.ok) refreshProfilePages();
  return result;
}

/** Remplace toute la vitrine : 0 à 3 cartes, dans l'ordre d'affichage. */
export async function setShowcaseAction(input: { cardIds: string[] }): Promise<ActionResult<{ showcaseCardIds: string[] }>> {
  const result = await runMemberAction(
    { name: "tcgProfileCards", enabled: isTcgUsagesActive(), schema: showcaseInputSchema, input },
    ({ userId, communityId }, { cardIds }) => setShowcase(userId, communityId, cardIds),
  );
  if (result.ok) refreshProfilePages();
  return result;
}

/** Consomme UN doublon contre un boost d'XP temporaire. */
export async function activateXpBoostAction(
  input: { cardId: string },
): Promise<ActionResult<{ rarity: OpenedCard["rarity"]; percent: number; startsAt: Date; expiresAt: Date; copiesLeft: number }>> {
  const result = await runMemberAction(
    { name: "tcgXpBoost", enabled: isTcgUsagesActive(), schema: cardInputSchema, input },
    async (member, { cardId }) => {
      if (!(await ownsCard(member, cardId))) return { ok: false, error: NOT_OWNED_CARD };
      return consumeCardForXpBoost(member.userId, member.communityId, cardId);
    },
  );
  if (result.ok) refreshCardPages();
  return result;
}
