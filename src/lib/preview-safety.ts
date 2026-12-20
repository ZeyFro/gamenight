/** Les appels historiques utilisent ce nom pour toutes les protections Preview.
 * Une Preview Vercel reste isolée, quelle que soit la configuration locale.
 * Sans nouveau réglage, garder le comportement historique.
 */
export function isVercelPreview(): boolean {
  const mode = process.env.GAMENIGHT_RUNTIME_MODE;
  return process.env.VERCEL_ENV === "preview" || (mode !== undefined && mode !== "primary");
}
