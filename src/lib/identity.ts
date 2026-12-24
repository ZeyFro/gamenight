import type { ProfileCosmeticKind } from "@/lib/profile-cosmetics";
import { getProfileCosmetic } from "@/lib/profile-cosmetics";
import type { ProfilePresentation } from "@/lib/profile-customization";
import { levelForXp, levelProgress, titleForLevel } from "@/lib/xp";

/** Carte d'identité d'un joueur (V5.2) : ce que montrent l'accueil, le profil et l'essayage de la boutique. Pur, utilisable côté navigateur. */
export interface Identity {
  name: string;
  avatar: string | null;
  bannerUrl: string | null;
  /** V6, « réduire les animations » : image fixe de la bannière ; `null` si l'app ne sait pas en faire. */
  stillBannerUrl?: string | null;
  presentation: ProfilePresentation | null;
  title: string;
  /** Couleur achetée dans la boutique ; colore le cercle d'XP quand aucune aura n'est équipée. */
  color: string | null;
  level: number;
  xp: { earned: number; needed: number; fraction: number };
}

export function buildIdentity(input: {
  user: { discordName: string; discordAvatar: string | null; bannerUrl: string | null; xpLifetime: number };
  presentation: ProfilePresentation | null;
  equipped: { TITLE: { value: string } | null; COLOR: { value: string } | null } | null;
}): Identity {
  const { user, presentation, equipped } = input;
  const level = levelForXp(user.xpLifetime);
  const { earned, needed, fraction } = levelProgress(user.xpLifetime);
  return {
    name: user.discordName,
    avatar: user.discordAvatar,
    bannerUrl: user.bannerUrl,
    presentation,
    title: presentation?.title?.name ?? equipped?.TITLE?.value ?? titleForLevel(level),
    color: equipped?.COLOR?.value ?? null,
    level,
    xp: { earned, needed, fraction },
  };
}

const SLOTS: Record<ProfileCosmeticKind, keyof Omit<ProfilePresentation, "effectsEnabled" | "showcase">> = {
  NAME_FONT: "nameFont", NAME_STYLE: "nameStyle", CARD_THEME: "cardTheme", FRAME_FX: "frameFx", BANNER_FX: "bannerFx", EFFECT: "effect", PROFILE_TITLE: "title", ENTRANCE: "entrance",
};

const BARE: ProfilePresentation = {
  effectsEnabled: true, nameFont: null, nameStyle: null, cardTheme: null, frameFx: null, bannerFx: null, effect: null, title: null, entrance: null, showcase: [],
};

/** La même identité avec un article essayé : rien n'est équipé ni enregistré. Un article inconnu ne change rien. */
export function tryOn(identity: Identity, item: { itemId: string; cosmeticKind: string; value: string | null }): Identity {
  if (item.cosmeticKind === "TITLE" && item.value) return { ...identity, title: item.value };
  if (item.cosmeticKind === "COLOR" && item.value) return { ...identity, color: item.value };
  const cosmetic = getProfileCosmetic(item.itemId);
  if (!cosmetic) return identity;
  const presentation = { ...(identity.presentation ?? BARE), [SLOTS[cosmetic.kind]]: cosmetic };
  return { ...identity, presentation, title: cosmetic.kind === "PROFILE_TITLE" ? cosmetic.name : identity.title };
}
