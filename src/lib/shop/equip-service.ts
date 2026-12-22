import { scopedPrismaForCommunityId } from "@/lib/community-scoped-client";
import {
  PROFILE_COSMETIC_KINDS,
  PROFILE_KIND_FIELD,
  getProfileCosmetic,
  type ProfileCosmeticKind,
} from "@/lib/profile-cosmetics";
import { saveCustomization } from "@/lib/profile-customization";
import { equipShopItem, getShopItem, type CosmeticKind } from "@/lib/xp-shop";
import { isShopRotationEnabled } from "./config";
import { getShopInventory } from "./inventory-service";

/**
 * Équipement d'un cosmétique issu de la boutique tournante (V03, PR C) : services SEULS, aucune action serveur, aucune UI.
 * Éteint (`SHOP_ROTATION_ENABLED`), refus `disabled` sans aucune lecture ni écriture.
 *
 * AUCUN troisième mécanisme : on réutilise les deux existants, chacun avec ses propres validations.
 *  - 7 types de profil (`PROFILE_COSMETICS`) : `saveCustomization` écrit la colonne `ProfileCustomization` du type
 *    (même validation de type et de possession, vitrine de badges non touchée) ; exige `PROFILE_CUSTOMIZATION_ENABLED`
 *    (sinon `disabled`) ;
 *  - 7 articles historiques (TITLE, FRAME, COLOR) : `equipShopItem` écrit `equipped*Id` de `CommunityMemberStats`.
 * Un seul cosmétique équipé par type : équiper remplace. La possession est celle de l'inventaire (acheté, gagné, booster) :
 * la semaine de rotation courante ne compte jamais (un article acheté reste équipable après la fin de sa semaine).
 * Aucune écriture d'XP ni de ledger.
 */

export type EquipKind = ProfileCosmeticKind | CosmeticKind;
export type EquipStatus = "equipped" | "unequipped" | "not_owned" | "invalid" | "disabled" | "busy";

const LEGACY_KINDS = ["TITLE", "FRAME", "COLOR"] as const satisfies readonly CosmeticKind[];

function isLegacyKind(kind: string): kind is CosmeticKind {
  return (LEGACY_KINDS as readonly string[]).includes(kind);
}
function isProfileKind(kind: string): kind is ProfileCosmeticKind {
  return (PROFILE_COSMETIC_KINDS as readonly string[]).includes(kind);
}

/** Traduction du résultat de `saveCustomization` (les statuts de vitrine ne peuvent pas survenir : aucun badge n'est fourni). */
function fromSave(status: Awaited<ReturnType<typeof saveCustomization>>, ok: "equipped" | "unequipped"): EquipStatus {
  if (status === "saved") return ok;
  if (status === "disabled" || status === "not_owned") return status;
  return "invalid";
}

/** Traduction du résultat de `equipShopItem` : « unavailable » (membre ou communauté inactifs) devient `invalid`, comme à l'achat. */
function fromLegacy(status: Awaited<ReturnType<typeof equipShopItem>>, ok: "equipped" | "unequipped"): EquipStatus {
  if (status === "equipped") return ok;
  if (status === "unavailable") return "invalid";
  return status;
}

export async function equipRotationCosmetic(userId: string, communityId: string, itemId: string, now: Date = new Date()): Promise<EquipStatus> {
  if (!isShopRotationEnabled()) return "disabled";

  const legacy = getShopItem(itemId);
  const profile = legacy ? null : getProfileCosmetic(itemId);
  if (!legacy && !profile) return "invalid";

  const inventory = await getShopInventory(userId, communityId, now);
  if (!inventory.enabled) return "disabled";
  if (!inventory.items.some((item) => item.itemId === itemId)) return "not_owned";

  if (legacy) return fromLegacy(await equipShopItem(userId, communityId, legacy.kind, legacy.id), "equipped");
  const field = PROFILE_KIND_FIELD[profile!.kind];
  return fromSave(await saveCustomization(userId, communityId, { [field]: profile!.id }, now), "equipped");
}

/** Retire le cosmétique équipé du type (idempotent : rien d'équipé = `unequipped`, sans erreur). Ne touche à aucun autre type ni à la vitrine. */
export async function unequipRotationCosmetic(userId: string, communityId: string, kind: EquipKind, now: Date = new Date()): Promise<EquipStatus> {
  if (!isShopRotationEnabled()) return "disabled";
  if (isLegacyKind(kind)) return fromLegacy(await equipShopItem(userId, communityId, kind, null), "unequipped");
  if (!isProfileKind(kind)) return "invalid";
  return fromSave(await saveCustomization(userId, communityId, { [PROFILE_KIND_FIELD[kind]]: null }, now), "unequipped");
}

export type EquippedCosmetic = { kind: EquipKind; itemId: string };
export type EquippedCosmetics = { enabled: false; equipped: [] } | { enabled: true; equipped: EquippedCosmetic[] };

/**
 * Cosmétiques actuellement choisis : colonnes de `ProfileCustomization` (7 types) et `equipped*Id` de `CommunityMemberStats`
 * (TITLE, FRAME, COLOR). Lecture seule, choix BRUTS stockés (aucun filtre de possession : un exclusif booster dont le soutien
 * a pris fin reste listé, c'est `buildPresentation` qui masque à l'affichage).
 */
export async function getEquippedCosmetics(userId: string, communityId: string): Promise<EquippedCosmetics> {
  if (!isShopRotationEnabled()) return { enabled: false, equipped: [] };
  const scopedDb = await scopedPrismaForCommunityId(communityId);
  const [customization, stats] = await Promise.all([
    scopedDb.profileCustomization.findUnique({ where: { communityId_userId: { communityId, userId } } }),
    scopedDb.communityMemberStats.findUnique({
      where: { communityId_userId: { communityId, userId } },
      select: { equippedTitleId: true, equippedFrameId: true, equippedColorId: true },
    }),
  ]);
  const equipped: EquippedCosmetic[] = [];
  for (const kind of PROFILE_COSMETIC_KINDS) {
    const itemId = customization?.[PROFILE_KIND_FIELD[kind]];
    if (itemId) equipped.push({ kind, itemId });
  }
  if (stats?.equippedTitleId) equipped.push({ kind: "TITLE", itemId: stats.equippedTitleId });
  if (stats?.equippedFrameId) equipped.push({ kind: "FRAME", itemId: stats.equippedFrameId });
  if (stats?.equippedColorId) equipped.push({ kind: "COLOR", itemId: stats.equippedColorId });
  return { enabled: true, equipped };
}
