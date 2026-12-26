import type { CardRarity } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { scopedPrismaForCommunityId } from "@/lib/community-scoped-client";
import { PROFILE_KIND_LABELS, getProfileCosmetic, isProfileCustomizationEnabled } from "@/lib/profile-cosmetics";
import type { SessionMember } from "@/lib/session-member";
import { CARDS_SOON } from "@/lib/tcg/booster-rules";
import { CARD_VIEW_SELECT, toCardView, type CardView } from "@/lib/tcg/card-view";
import { hasDrawableCard } from "@/lib/tcg/drawable-cards";
import { getShopItem, type CosmeticKind } from "@/lib/xp-shop";
import { getEquippedCosmetics, type EquipKind } from "./equip-service";
import { getShopInventory, type ShopInventorySource } from "./inventory-service";
import { weeklyPurchaseLimit } from "./config";
import { closedShelfForItem, shelfOpensAt } from "./grade-shelves";
import type { ShopOfferKind } from "./rotation-rules";
import { getShopRotation, type ShopOfferPreview } from "./rotation-service";

/**
 * Lecture de l'écran « Boutique de la semaine » : assemblage des services existants, aucune règle nouvelle. À appeler par
 * `src/app/profil/boutique/rotation-reads.ts`, qui contrôle l'interrupteur puis la session. Seule écriture possible : celle du moteur,
 * qui publie la semaine COURANTE à sa première lecture (`getShopRotation`). La semaine suivante est calculée, jamais écrite.
 * Dates en ISO : tout le résultat peut être passé tel quel à un composant client.
 */

const LEGACY_KIND_LABELS: Record<CosmeticKind, string> = { TITLE: "Titre", FRAME: "Cadre", COLOR: "Couleur" };

export const NEXT_WEEK_NOTICE = "Aperçu : les articles et les prix peuvent encore changer avant lundi.";

/** Présentation d'un cosmétique du catalogue. */
export interface ShopCosmeticView {
  itemId: string;
  cosmeticKind: EquipKind;
  /** Type affichable (« Couleur du pseudo », « Titre »…). */
  typeLabel: string;
  name: string;
  description: string | null;
  /** Articles historiques seulement (TITLE : texte ; FRAME, COLOR : couleur hexadécimale). Les autres s'affichent par la classe `pc-<itemId>`. */
  value: string | null;
}

export interface ShopPreviewOffer {
  kind: ShopOfferKind;
  itemId: string;
  typeLabel: string;
  name: string;
  description: string | null;
  /** Rareté de la carte ; `null` pour un booster ou un cosmétique, qui n'en ont pas. */
  rarity: CardRarity | null;
  priceXp: number;
  /** Détail d'un cosmétique, sinon `null`. */
  cosmetic: ShopCosmeticView | null;
  /** Carte de la semaine, sinon `null`. */
  card: CardView | null;
  /** Cosmétique déjà possédé (acheté, gagné, attribué). Toujours `false` pour un booster ou une carte, qui se cumulent. */
  owned: boolean;
}

export interface ShopCurrentOffer extends ShopPreviewOffer {
  /** À passer à `buyShopOfferAction`. */
  id: string;
  /** Exemplaires achetés cette semaine, à passer tel quel à `buyShopOfferAction` (`alreadyPurchased`). */
  purchased: number;
  /** Exemplaires permis par semaine : 3 boosters, sinon 1. */
  limit: number;
  /** Le solde couvre le prix (indépendant de la possession). */
  affordable: boolean;
  /** `null` = achetable maintenant ; sinon la raison, affichable telle quelle. */
  buyBlocker: { code: "purchased_this_week" | "already_owned" | "grade_locked" | "no_cards" | "insufficient_xp"; message: string } | null;
}

export interface ShopInventoryEntry extends ShopCosmeticView {
  source: ShopInventorySource;
  acquiredAt: string | null;
  equipped: boolean;
  /** `false` : la personnalisation du profil est éteinte, cet article ne peut être ni équipé ni retiré. */
  canEquip: boolean;
}

export interface WeeklyShopScreen {
  xpBalance: number;
  /** `endsAt` : lundi 00:00 à Paris, fin (exclue) de la semaine. `msRemaining` : calculé par le serveur, à l'abri d'une horloge déréglée. */
  current: { weekKey: string; endsAt: string; msRemaining: number; offers: ShopCurrentOffer[] };
  /** Calculée, jamais écrite : `notice` rappelle qu'elle peut changer. Ses offres n'ont pas d'`id` et ne s'achètent pas. */
  next: { weekKey: string; startsAt: string; notice: string; offers: ShopPreviewOffer[] };
  /** Cosmétiques possédés, du plus récent au plus ancien. */
  inventory: ShopInventoryEntry[];
  /** Choix enregistrés, un par type au plus. Peut contenir un exclusif booster qui n'est plus dans `inventory` (soutien terminé). */
  equipped: ShopCosmeticView[];
}

function describeCosmetic(itemId: string): ShopCosmeticView | null {
  const legacy = getShopItem(itemId);
  if (legacy) return { itemId, cosmeticKind: legacy.kind, typeLabel: LEGACY_KIND_LABELS[legacy.kind], name: legacy.name, description: null, value: legacy.value };
  const item = getProfileCosmetic(itemId);
  return item && { itemId, cosmeticKind: item.kind, typeLabel: PROFILE_KIND_LABELS[item.kind], name: item.name, description: item.description, value: null };
}

/** `null` : article disparu du catalogue depuis la publication, donc impossible à présenter. */
function describeOffer(offer: ShopOfferPreview, cards: ReadonlyMap<string, CardView>, ownedIds: ReadonlySet<string>): ShopPreviewOffer | null {
  const { kind, itemId, priceXp } = offer;
  const base = { kind, itemId, priceXp, rarity: null, cosmetic: null, card: null, owned: false };
  if (kind === "BOOSTER") return { ...base, typeLabel: "Booster", name: "Booster de cartes", description: null };
  if (kind === "WEEKLY_CARD") {
    const card = cards.get(itemId);
    return card ? { ...base, typeLabel: "Carte de la semaine", name: card.name, description: card.quote, rarity: card.rarity, card } : null;
  }
  const cosmetic = describeCosmetic(itemId);
  return cosmetic && { ...base, typeLabel: cosmetic.typeLabel, name: cosmetic.name, description: cosmetic.description, cosmetic, owned: ownedIds.has(itemId) };
}

function buyBlocker(offer: ShopPreviewOffer, purchased: number, limit: number, xpBalance: number, cardsAvailable: boolean, xpLifetime: number): ShopCurrentOffer["buyBlocker"] {
  if (purchased >= limit) return { code: "purchased_this_week", message: limit > 1 ? `Limite atteinte : ${limit} par semaine.` : "Déjà acheté cette semaine." };
  if (offer.owned) return { code: "already_owned", message: "Tu possèdes déjà cet article." };
  const shelf = offer.kind === "COSMETIC" ? closedShelfForItem(offer.itemId, xpLifetime) : null;
  if (shelf) return { code: "grade_locked", message: shelfOpensAt(shelf) };
  if (offer.kind === "BOOSTER" && !cardsAvailable) return { code: "no_cards", message: `${CARDS_SOON}.` };
  if (xpBalance < offer.priceXp) return { code: "insufficient_xp", message: `Il te manque ${offer.priceXp - xpBalance} XP.` };
  return null;
}

export async function readWeeklyShop({ userId, communityId }: SessionMember, now: Date = new Date()): Promise<WeeklyShopScreen> {
  const rotation = await getShopRotation(now);
  // L'appelant a déjà contrôlé l'interrupteur : arriver ici éteint est une erreur de programmation.
  if (!rotation.enabled) throw new Error("Boutique de la semaine éteinte");
  const { current, next } = rotation;

  const scopedDb = await scopedPrismaForCommunityId(communityId);
  const cardIds = [...current.offers, ...next.offers].filter((offer) => offer.kind === "WEEKLY_CARD").map((offer) => offer.itemId);
  const [stats, purchases, inventory, equipment, cardRows, cardsAvailable] = await Promise.all([
    scopedDb.communityMemberStats.findUnique({ where: { communityId_userId: { communityId, userId } }, select: { xpBalance: true, xpLifetime: true } }),
    scopedDb.shopPurchase.findMany({ where: { communityId, userId, weekKey: current.weekKey }, select: { itemId: true, quantity: true } }),
    getShopInventory(userId, communityId, now),
    getEquippedCosmetics(userId, communityId),
    cardIds.length > 0 ? prisma.card.findMany({ where: { id: { in: cardIds } }, select: CARD_VIEW_SELECT }) : [],
    current.offers.some((offer) => offer.kind === "BOOSTER") ? hasDrawableCard(prisma) : true,
  ]);

  const xpBalance = stats?.xpBalance ?? 0;
  const quantities = new Map(purchases.map((row) => [row.itemId, row.quantity]));
  const ownedIds = new Set<string>(inventory.items.map((item) => item.itemId));
  const equippedIds = new Set<string>(equipment.equipped.map((item) => item.itemId));
  const cards = new Map(cardRows.map((row) => [row.id, toCardView(row)]));
  const profileEnabled = isProfileCustomizationEnabled();

  return {
    xpBalance,
    current: {
      weekKey: current.weekKey,
      endsAt: current.endsAt.toISOString(),
      msRemaining: current.msRemaining,
      offers: current.offers.flatMap((row) => {
        const offer = describeOffer(row, cards, ownedIds);
        if (!offer) return [];
        const purchased = quantities.get(row.itemId) ?? 0;
        const limit = weeklyPurchaseLimit(row.kind);
        return [{ ...offer, id: row.id, purchased, limit, affordable: xpBalance >= row.priceXp, buyBlocker: buyBlocker(offer, purchased, limit, xpBalance, cardsAvailable, stats?.xpLifetime ?? 0) }];
      }),
    },
    next: {
      weekKey: next.weekKey,
      startsAt: next.startsAt.toISOString(),
      notice: NEXT_WEEK_NOTICE,
      offers: next.offers.flatMap((row) => describeOffer(row, cards, ownedIds) ?? []),
    },
    inventory: inventory.items.flatMap((item) => {
      const view = describeCosmetic(item.itemId);
      if (!view) return [];
      return [{
        ...view, source: item.source, acquiredAt: item.acquiredAt?.toISOString() ?? null,
        equipped: equippedIds.has(item.itemId), canEquip: profileEnabled || getShopItem(item.itemId) !== null,
      }];
    }),
    equipped: equipment.equipped.flatMap((item) => describeCosmetic(item.itemId) ?? []),
  };
}
