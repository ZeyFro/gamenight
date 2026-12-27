"use server";

import { revalidatePath } from "next/cache";
import { getProfileCosmetic } from "@/lib/profile-cosmetics";
import { runMemberAction, type ActionResult } from "@/lib/session-member";
import { isShopRotationEnabled } from "@/lib/shop/config";
import { equipRotationCosmetic, getEquippedCosmetics, unequipRotationCosmetic, type EquipStatus } from "@/lib/shop/equip-service";
import { purchaseShopOffer, type PurchaseShopOfferStatus } from "@/lib/shop/purchase-service";
import { CARDS_SOON } from "@/lib/tcg/booster-rules";
import { shopCosmeticInputSchema, shopOfferInputSchema } from "@/lib/validations";
import { getShopItem } from "@/lib/xp-shop";

/**
 * Actions de la boutique de la semaine (contrat : docs/BOUTIQUE_ROTATION.md). Membre et communauté viennent de la session ; le client
 * n'envoie qu'un identifiant et, pour un achat, le nombre affiché. Le prix est relu en base par le moteur, dans la transaction d'achat. Ne jamais les appeler pendant un rendu.
 */

const PURCHASE_REFUSALS: Record<Exclude<PurchaseShopOfferStatus, "purchased">, string> = {
  already_owned: "Cet achat est déjà enregistré : aucun XP n'a été débité en plus.",
  limit_reached: "Tu as atteint la limite de la semaine pour cet article : aucun XP n'a été débité.",
  insufficient: "Tu n'as pas assez d'XP pour cet article.",
  grade_locked: "Ce rayon n'est pas encore ouvert à ton grade : aucun XP n'a été débité.",
  not_current: "La boutique a changé de semaine : cette offre n'est plus en vente. Recharge la page.",
  no_cards: `${CARDS_SOON} : aucun XP n'a été débité.`,
  disabled: "Cet article n'est pas disponible pour le moment.",
  invalid: "Cette offre n'existe pas ou n'est plus en vente. Recharge la page.",
  busy: "La boutique est occupée. Rien n'a été débité : réessaie dans un instant.",
};

const EQUIP_REFUSALS: Record<Exclude<EquipStatus, "equipped" | "unequipped">, string> = {
  not_owned: "Tu dois posséder cet article pour l'équiper.",
  invalid: "Cet article ne peut pas être équipé.",
  disabled: "La personnalisation du profil n'est pas encore ouverte.",
  busy: "Ton profil est occupé. Rien n'a changé : réessaie dans un instant.",
};

/** Essayer plusieurs articles à la suite est normal : un peu plus que les 10 actions par minute habituelles. */
const EQUIP_LIMIT = { limit: 20 };

/** Un refus du moteur vient souvent d'un écran périmé (nouvelle semaine, achat dans un autre onglet) : on le rafraîchit aussi. */
function refreshAfter(result: ActionResult<object>, paths: string[], layouts: string[] = []) {
  if (!result.ok && result.reason !== "refused") return;
  for (const path of paths) revalidatePath(path);
  for (const path of layouts) revalidatePath(path, "layout");
}

function refreshEquipment(result: ActionResult<object>) {
  refreshAfter(result, ["/", "/profil", "/profil/boutique", "/profil/personnalisation"], ["/potes"]);
}

/**
 * Achète un exemplaire d'une offre de la semaine courante. `alreadyPurchased` est le nombre AFFICHÉ (`offer.purchased`) : un appel rejoué ou
 * doublé envoie le même nombre et est refusé sans débit, même quand la limite permet plusieurs exemplaires.
 */
export async function buyShopOfferAction(input: { offerId: string; alreadyPurchased: number }): Promise<ActionResult<object>> {
  const result = await runMemberAction<{ offerId: string; alreadyPurchased: number }, object>(
    { name: "shopBuyOffer", enabled: isShopRotationEnabled(), schema: shopOfferInputSchema, input },
    async ({ userId, communityId }, { offerId, alreadyPurchased }) => {
      const status = await purchaseShopOffer(userId, communityId, offerId, new Date(), alreadyPurchased);
      return status === "purchased" ? { ok: true } : { ok: false, error: PURCHASE_REFUSALS[status] };
    },
  );
  refreshAfter(result, ["/", "/profil", "/profil/boutique", "/profil/personnalisation"]);
  return result;
}

/** Équipe un cosmétique possédé ; il remplace celui du même type. */
export async function equipShopCosmeticAction(input: { itemId: string }): Promise<ActionResult<object>> {
  const result = await runMemberAction<{ itemId: string }, object>(
    { name: "shopEquip", enabled: isShopRotationEnabled(), schema: shopCosmeticInputSchema, input, rateLimit: EQUIP_LIMIT },
    async ({ userId, communityId }, { itemId }) => {
      const status = await equipRotationCosmetic(userId, communityId, itemId);
      return status === "equipped" || status === "unequipped" ? { ok: true } : { ok: false, error: EQUIP_REFUSALS[status] };
    },
  );
  refreshEquipment(result);
  return result;
}

/** Retire CE cosmétique s'il est équipé. Sinon rien ne change et la réponse reste `ok` : un écran périmé ne retire pas un autre article. */
export async function unequipShopCosmeticAction(input: { itemId: string }): Promise<ActionResult<object>> {
  const result = await runMemberAction<{ itemId: string }, object>(
    { name: "shopEquip", enabled: isShopRotationEnabled(), schema: shopCosmeticInputSchema, input, rateLimit: EQUIP_LIMIT },
    async ({ userId, communityId }, { itemId }) => {
      const kind = getShopItem(itemId)?.kind ?? getProfileCosmetic(itemId)?.kind;
      if (!kind) return { ok: false, error: EQUIP_REFUSALS.invalid };
      const { equipped } = await getEquippedCosmetics(userId, communityId);
      if (!equipped.some((item) => item.itemId === itemId)) return { ok: true };
      const status = await unequipRotationCosmetic(userId, communityId, kind);
      return status === "equipped" || status === "unequipped" ? { ok: true } : { ok: false, error: EQUIP_REFUSALS[status] };
    },
  );
  refreshEquipment(result);
  return result;
}
