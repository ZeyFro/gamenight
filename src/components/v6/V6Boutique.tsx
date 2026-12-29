import type { User } from "@prisma/client";
import { getWeeklyShopScreen } from "@/app/profil/boutique/rotation-reads";
import { loadOwnIdentity } from "@/lib/home-v5";
import type { CommunityProgress } from "@/lib/member-stats";
import { isProfileCustomizationEnabled, PROFILE_COSMETIC_KINDS, PROFILE_KIND_FIELD, SHOWCASE_MAX, SHOWCASE_MIN } from "@/lib/profile-cosmetics";
import { getCustomizationState } from "@/lib/profile-customization";
import { isClosedReward } from "@/lib/reward-gates";
import { closedShelf, isGradeShelvesEnabled } from "@/lib/shop/grade-shelves";
import { getTowerSeasonHonoursForProfile } from "@/lib/tower-season-awards";
import { isTowerSeasonAwardsEnabled } from "@/lib/tower-season-awards-rules";
import { nowMs } from "@/lib/wallclock";
import { levelForXp, rankForLevel } from "@/lib/xp";
import { getShopItem, getShopState } from "@/lib/xp-shop";
import { buildStudioItems, shelfFromView, studioTabs, type StudioInput } from "./studio-items";
import { V6Studio } from "./V6Studio";
import { V6StudioSettings } from "./V6StudioSettings";

/** Messages des actions de la boutique et de la personnalisation, qui arrivent ici sur la même page. */
const NOTICES: Record<string, { ok: boolean; text: string }> = {
  purchased: { ok: true, text: "Achat effectué." },
  equipped: { ok: true, text: "Équipement mis à jour." },
  saved: { ok: true, text: "Personnalisation enregistrée." },
  effects_saved: { ok: true, text: "Préférence d’effets enregistrée." },
  owned: { ok: false, text: "Tu possèdes déjà cet objet : aucun XP n’a été débité en plus." },
  insufficient: { ok: false, text: "Ton solde XP est insuffisant. Rien n’a été débité." },
  not_owned: { ok: false, text: "Tu dois posséder cet objet pour le porter." },
  invalid: { ok: false, text: "Cet objet n’est pas disponible. Rien n’a changé." },
  locked: { ok: false, text: "Ce rayon n’est pas encore ouvert à ton grade. Rien n’a été débité." },
  unavailable: { ok: false, text: "Cette communauté n’est plus accessible." },
  no_community: { ok: false, text: "Choisis une communauté pour utiliser sa réserve d’XP." },
  busy: { ok: false, text: "Demande non traitée. Rien n’a changé : réessaie dans un instant." },
  disabled: { ok: false, text: "La personnalisation du profil n’est pas ouverte." },
  showcase_too_few: { ok: false, text: `La vitrine doit contenir au moins ${SHOWCASE_MIN} badges (ou aucun).` },
  showcase_too_many: { ok: false, text: `La vitrine ne peut pas dépasser ${SHOWCASE_MAX} badges.` },
  showcase_duplicate: { ok: false, text: "Un badge ne peut figurer qu’une fois dans la vitrine." },
  showcase_locked: { ok: false, text: "Seuls les badges que tu as débloqués peuvent figurer dans la vitrine." },
};

/** Lectures de la boutique V6 : boutique permanente, boutique de la semaine et personnalisation. Aucune règle nouvelle. */
export async function V6Boutique({ user, communityId, status, view }: { user: User & CommunityProgress; communityId: string; status?: string; view?: string }) {
  const customizationOpen = isProfileCustomizationEnabled();
  // La lecture de la personnalisation attribue d'abord ce qui vient d'être gagné : la suite doit le voir.
  const state = customizationOpen ? await getCustomizationState(user.id, communityId) : null;
  const [shop, weekly, identity, honours] = await Promise.all([
    getShopState(user.id, communityId),
    getWeeklyShopScreen(),
    loadOwnIdentity(user),
    customizationOpen && isTowerSeasonAwardsEnabled() ? getTowerSeasonHonoursForProfile(user.id, user.id) : null,
  ]);
  const week = weekly.state === "ok" ? weekly : null;
  const equipped: StudioInput["equipped"] = { ...shop.equipped };
  for (const kind of PROFILE_COSMETIC_KINDS) equipped[kind] = state?.customization?.[PROFILE_KIND_FIELD[kind]] ?? null;
  // Un achat brut suffit pour un ancien article ; pour le reste, `state.owned` est la règle unique de possession.
  const ownedIds = new Set([...shop.ownedIds].filter((id) => !state || getShopItem(id)).concat(...(state?.owned ?? [])));
  const shelfOf = (kind: Parameters<typeof closedShelf>[0]) => closedShelf(kind, shop.xpLifetime);
  const items = buildStudioItems({ customizationOpen, week, ownedIds, equipped, isClosedReward, closedShelf: shelfOf });
  const level = levelForXp(shop.xpLifetime);
  const renderedAt = nowMs();

  const tabs = studioTabs(items, shelfOf);
  return (
    <V6Studio
      identity={identity}
      balance={shop.balance}
      items={items}
      tabs={tabs}
      initialTab={shelfFromView(view, tabs)}
      level={isGradeShelvesEnabled() ? `${rankForLevel(level).name} (niveau ${level})` : null}
      weekEndsAt={week ? Date.parse(week.current.endsAt) : null}
      renderedAt={renderedAt}
      rotationOpen={week !== null}
      initialFilter={view === "moi" ? "mine" : view === "semaine" && week ? "week" : "all"}
      notice={(status && Object.hasOwn(NOTICES, status) && NOTICES[status]) || null}
    >
      <V6StudioSettings state={state} honours={honours} next={week?.next ?? null} showcaseOpen={status?.startsWith("showcase_")} />
    </V6Studio>
  );
}
