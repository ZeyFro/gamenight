import type { AuraRarity } from "@/lib/auras";
import {
  farFloorTitleIds, isAwaitingRule, isRetiredFromShop, isRotationOnly, PROFILE_COSMETICS, PROFILE_KIND_LABELS,
  type ProfileCosmetic, type ProfileCosmeticKind,
} from "@/lib/profile-cosmetics";
import type { ShopCurrentOffer, WeeklyShopScreen } from "@/lib/shop/screen-reads";
import { shelfOpensAt, type ClosedShelf, type ShelfKind } from "@/lib/shop/grade-shelves";
import { XP_SHOP_ITEMS, type CosmeticKind } from "@/lib/xp-shop";
import { cosmeticRarity, STUDIO_TABS } from "./cosmetic-rarity";

/**
 * Rayons de la boutique V6 : assemble le catalogue, la semaine et ce que possède le membre. Pur : le serveur lit, puis passe le
 * résultat à `V6Studio`, qui ne fait qu'afficher. Le prix et le droit d'achat restent vérifiés par les actions serveur.
 */

export type StudioKind = ProfileCosmeticKind | CosmeticKind;
/** `WEEKLY_EXTRA` : booster et carte de la semaine, qui s'achètent mais ne s'essaient ni ne se portent. */
export type StudioItemKind = StudioKind | "WEEKLY_EXTRA";

export type StudioStatus =
  | "worn" // porté
  | "paused" // choisi, mais le droit est en pause (C089) : le choix reste enregistré
  | "owned"
  | "sale" // en vente maintenant, au prix `price`
  | "sold" // booster ou carte : limite de la semaine atteinte
  | "soon" // booster : aucune carte tirable, l'achat est fermé
  | "later" // aura absente de la semaine : s'essaie, ne s'achète pas
  | "locked" // en vente, mais le rayon n'est pas ouvert à ce grade (V08) : s'essaie, ne s'achète pas
  | "earn" // se gagne, avec une condition réelle
  | "unavailable"; // aucun moyen de l'obtenir aujourd'hui : rien n'est promis

export interface StudioItem {
  id: string;
  kind: StudioItemKind;
  tab: string;
  typeLabel: string;
  name: string;
  description: string | null;
  /** Articles historiques : texte du titre ou couleur hexadécimale. */
  value: string | null;
  rarity: AuraRarity;
  status: StudioStatus;
  /** Prix demandé, seulement si l'article est en vente maintenant ou le sera (`soon`). */
  price: number | null;
  /** Condition d'obtention, ou raison pour laquelle rien ne peut être fait. */
  hint: string | null;
  /** Étage de la Tour, palier du pass ou grade requis, écrit sur la vignette à la place de « À gagner ». */
  milestone?: string;
  /** Dans la sélection de la semaine, possédé ou non. */
  inWeek: boolean;
  /** Offre de la semaine : l'achat passe alors par `buyShopOfferAction`, avec le nombre affiché. */
  offer: Pick<ShopCurrentOffer, "id" | "purchased" | "limit"> | null;
  image: string | null;
  /** `false` : la personnalisation est éteinte, l'article reste acquis mais ne peut être ni porté ni retiré. */
  canEquip: boolean;
}

export interface StudioInput {
  customizationOpen: boolean;
  /** Boutique de la semaine, `null` si elle est éteinte. */
  week: Pick<WeeklyShopScreen, "current"> | null;
  ownedIds: ReadonlySet<string>;
  /** Choix ENREGISTRÉS (bruts : un choix en pause y figure). */
  equipped: Partial<Record<StudioKind, string | null>>;
  /** Récompense fermée pour l'instant : album, Tour, pass, titre en duo (`isClosedReward`, reward-gates.ts, qui lit les interrupteurs côté serveur). */
  isClosedReward: (item: ProfileCosmetic) => boolean;
  /** Rayon fermé au grade du membre (`closedShelf`, grade-shelves.ts, qui lit l'interrupteur côté serveur). Absent : tout est ouvert. */
  closedShelf?: (kind: ShelfKind) => ClosedShelf | null;
}

export const UNAVAILABLE_HINT = "Tu peux l’essayer, mais rien ne permet encore de l’obtenir.";
export const PAUSED_HINT = "Ton choix est gardé. Il se réaffiche dès que ton droit est de nouveau actif.";
export const CLOSED_HINT = "C’est à toi. La personnalisation du profil n’est pas ouverte pour le moment.";
const LATER_HINT = "Pas en vente cette semaine. Elle reviendra dans une prochaine sélection.";

const LEGACY: Record<CosmeticKind, { tab: string; label: string; description: string }> = {
  TITLE: { tab: "titres", label: "Ancien titre", description: "Titre de la première boutique." },
  COLOR: { tab: "pseudos", label: "Ancienne couleur", description: "Colore ton cercle d’XP quand tu ne portes pas d’aura." },
  FRAME: { tab: "auras", label: "Ancien cadre", description: "Contour de couleur autour de ta photo." },
};

/** Les bannières ne sont pas dans la maquette : elles rejoignent les thèmes de carte. */
const tabOf = (kind: ProfileCosmeticKind) => (STUDIO_TABS.find(({ kinds }) => kinds.includes(kind)) ?? STUDIO_TABS[STUDIO_TABS.length - 1]).id;

export function buildStudioItems({ customizationOpen, week, ownedIds, equipped, isClosedReward, closedShelf }: StudioInput): StudioItem[] {
  const offers = new Map((week?.current.offers ?? []).map((offer) => [offer.itemId, offer]));
  const offerOf = (id: string) => {
    const offer = offers.get(id);
    return offer ? { price: offer.priceXp, offer: { id: offer.id, purchased: offer.purchased, limit: offer.limit } } : null;
  };
  const items: StudioItem[] = [];
  const farTitles = farFloorTitleIds(ownedIds);

  // L'ordre est celui du catalogue, comme dans la maquette ; les anciens cadres et les bannières ferment leur rayon.
  const last = (item: ProfileCosmetic) => Number(item.kind === "BANNER_FX" || (item.kind === "FRAME_FX" && !item.id.startsWith("aura-")));
  for (const item of [...PROFILE_COSMETICS].sort((a, b) => last(a) - last(b))) {
    const owned = ownedIds.has(item.id);
    const chosen = equipped[item.kind] === item.id;
    if ((!customizationOpen && !owned) || (!chosen && farTitles.has(item.id))) continue;
    const base = {
      id: item.id, kind: item.kind, tab: tabOf(item.kind), typeLabel: PROFILE_KIND_LABELS[item.kind], name: item.name, description: item.description,
      value: null, rarity: cosmeticRarity(item), price: null, hint: null, inWeek: offers.has(item.id), offer: null, image: null, canEquip: customizationOpen,
    };
    if (chosen || owned) {
      items.push({ ...base, status: !owned ? "paused" : chosen ? "worn" : "owned", hint: !customizationOpen ? CLOSED_HINT : owned ? null : PAUSED_HINT });
      continue;
    }
    const { acquisition } = item;
    if (acquisition.mode !== "SHOP") {
      // Récompense fermée : elle n'est pas annoncée. Règle pas encore décidée : l'objet s'essaie, sans rien promettre.
      if (isClosedReward(item)) continue;
      items.push(isAwaitingRule(item) ? { ...base, status: "unavailable", hint: UNAVAILABLE_HINT } : { ...base, status: "earn", hint: acquisition.hint, milestone: acquisition.mode === "EARNED" && acquisition.gate ? acquisition.hint : undefined });
      continue;
    }
    if (isRetiredFromShop(item)) continue;
    const offer = offerOf(item.id);
    if (offer) items.push({ ...base, status: "sale", ...offer });
    else if (!isRotationOnly(item)) items.push({ ...base, status: "sale", price: acquisition.price });
    else if (week) items.push({ ...base, status: "later", hint: LATER_HINT }); // rotation éteinte : « reviendra » serait faux
  }

  // Anciens articles : visibles chez ceux qui les ont, quand la semaine en propose un, ou quand ils sont toute la boutique.
  for (const item of XP_SHOP_ITEMS) {
    const { tab, label, description } = LEGACY[item.kind];
    const owned = ownedIds.has(item.id);
    const offer = offerOf(item.id);
    if (!owned && (item.retired || (!offer && customizationOpen))) continue;
    items.push({
      id: item.id, kind: item.kind, tab, typeLabel: label, name: item.name, description, value: item.value,
      rarity: cosmeticRarity({ id: item.id, kind: "NAME_STYLE", name: item.name, description, acquisition: { mode: "SHOP", price: item.price } }),
      status: owned ? (equipped[item.kind] === item.id ? "worn" : "owned") : "sale",
      price: owned ? null : item.price, hint: null, inWeek: Boolean(offer), offer: null, image: null, canEquip: true, ...(owned ? null : offer),
    });
  }

  for (const offer of offers.values()) {
    if (offer.cosmetic) continue;
    const sold = offer.purchased >= offer.limit;
    const soon = offer.buyBlocker?.code === "no_cards";
    items.push({
      id: offer.id, kind: "WEEKLY_EXTRA", tab: "", typeLabel: offer.typeLabel, name: offer.name, description: offer.description, value: null,
      rarity: offer.rarity ?? "COMMON", status: sold ? "sold" : soon ? "soon" : "sale", price: sold ? null : offer.priceXp,
      hint: sold || soon ? offer.buyBlocker?.message ?? null : null, inWeek: true, offer: { id: offer.id, purchased: offer.purchased, limit: offer.limit },
      image: offer.card?.image ?? null, canEquip: false,
    });
  }
  // Rayon fermé : ce qui était à vendre (ou devait le redevenir) perd son prix et son offre. Ce qui est à soi n'est pas touché.
  return items.map((item) => {
    const shelf = (item.status === "sale" || item.status === "later") && item.kind !== "WEEKLY_EXTRA" ? closedShelf?.(item.kind) : null;
    return shelf ? { ...item, status: "locked" as const, price: null, offer: null, hint: `${shelfOpensAt(shelf)} Tu peux déjà l’essayer.`, milestone: `Grade ${shelf.grade}` } : item;
  });
}

/** Rayons à montrer : ceux qui contiennent quelque chose. `locked` : la phrase d'ouverture d'un rayon fermé. */
export function studioTabs(items: readonly StudioItem[], closedShelf?: (kind: ShelfKind) => ClosedShelf | null) {
  return STUDIO_TABS.filter(({ id }) => items.some((item) => item.tab === id)).map(({ id, label, kinds }) => {
    const shelf = closedShelf?.(kinds[0]);
    return { id, label, locked: shelf ? shelfOpensAt(shelf) : null };
  });
}

/** Les liens de la vitrine ne peuvent sélectionner qu’un rayon déjà visible. */
export function shelfFromView(view: string | undefined, tabs: readonly { id: string }[]) {
  return tabs.find(({ id }) => id === view)?.id;
}
