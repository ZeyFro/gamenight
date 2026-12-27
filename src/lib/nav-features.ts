import type { NavFeatures } from "@/components/nav-links";
import { isNewDesignEnabled } from "@/lib/appearance";
import { boostersEnabled } from "@/lib/booster-support";
import { isMissionsEnabled } from "@/lib/missions/config";
import { isTcgEnabled } from "@/lib/tcg/config";

/** Interrupteurs qui ajoutent des liens au menu, lus une seule fois côté serveur. */
export function navFeatures(): NavFeatures {
  return { cards: isTcgEnabled(), missions: isMissionsEnabled(), newDesign: isNewDesignEnabled(), boosters: boostersEnabled() };
}
