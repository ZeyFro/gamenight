import type { CardRarity } from "@prisma/client";
import { FRAGMENTS_PER_RECYCLED_COPY, FRAGMENTS_TO_CRAFT } from "@/lib/tcg/config";

/**
 * Règles pures des doublons (T05). Aucune base ici : tout est testable sans Postgres.
 * Une rareté absente des tables de `config.ts` (mythique, Sommet, valeur inconnue) n'est ni recyclable ni fabricable.
 */

function lookup(table: Readonly<Record<string, number>>, rarity: string): number | null {
  return Object.prototype.hasOwnProperty.call(table, rarity) ? table[rarity] : null;
}

/** Fragments gagnés pour UNE copie recyclée, `null` si la rareté n'est pas recyclable. */
export function recycleValue(rarity: CardRarity | string): number | null {
  return lookup(FRAGMENTS_PER_RECYCLED_COPY, rarity);
}

/** Coût en fragments pour fabriquer une carte précise, `null` si la rareté n'est pas fabricable. */
export function craftCost(rarity: CardRarity | string): number | null {
  return lookup(FRAGMENTS_TO_CRAFT, rarity);
}

/** Copies recyclables : tout ce qui dépasse la dernière copie (on ne recycle jamais la dernière). */
export function recyclableCopies(quantity: number): number {
  return Math.max(0, Math.floor(quantity) - 1);
}

export type RecycleCheck = { ok: true; fragments: number } | { ok: false; error: string };

/** Valide un recyclage de `count` copies d'une carte possédée en `owned` exemplaires. */
export function checkRecycle(rarity: CardRarity | string, owned: number, count: number): RecycleCheck {
  if (!Number.isInteger(count) || count < 1) return { ok: false, error: "Indique un nombre de copies à recycler (au moins 1)." };
  const value = recycleValue(rarity);
  if (value === null) return { ok: false, error: "Cette rareté ne peut pas être recyclée." };
  if (count > recyclableCopies(owned)) {
    return { ok: false, error: owned <= 1 ? "Ta dernière copie ne peut pas être recyclée." : `Tu n'as que ${recyclableCopies(owned)} doublon(s) à recycler : la dernière copie est conservée.` };
  }
  return { ok: true, fragments: value * count };
}
