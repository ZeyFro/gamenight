import { isNewDesignEnabled } from "@/lib/appearance";

/** Écrans V6 (`V6_ENABLED`), éteints par défaut. La V6 reprend les couleurs de la V5.2 : sans `NEW_DESIGN_ENABLED`, elle reste éteinte. */
export function isV6Enabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.V6_ENABLED === "true" && isNewDesignEnabled(env);
}
