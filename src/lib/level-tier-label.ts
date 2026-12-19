import { rankForLevel } from "@/lib/xp";

/** Libellé compact du niveau d'un membre : « Niveau 4 · Bronze » (niveau, puis palier de rang). */
export function levelTierLabel(level: number): string {
  return `Niveau ${level} · ${rankForLevel(level).name}`;
}
