import "server-only";
import { readAsMember, type ScreenState } from "@/lib/session-member";
import { isShopRotationEnabled } from "@/lib/shop/config";
import { readWeeklyShop, type WeeklyShopScreen } from "@/lib/shop/screen-reads";

/** Tout l'écran « Boutique de la semaine » en une lecture (contrat : docs/BOUTIQUE_ROTATION.md). Interrupteur puis session vérifiés ici. */
export async function getWeeklyShopScreen(): Promise<ScreenState<WeeklyShopScreen>> {
  return readAsMember(isShopRotationEnabled(), (member) => readWeeklyShop(member));
}
