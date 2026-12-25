import { isV6Enabled } from "@/lib/v6";

/** Bilan de l'année (S03), ÉTEINT par défaut : `YEAR_RECAP_ENABLED=true` (exactement) l'allume, et seulement avec la V6, dont il utilise l'affichage. */
export function isYearRecapEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.YEAR_RECAP_ENABLED === "true" && isV6Enabled(env);
}
