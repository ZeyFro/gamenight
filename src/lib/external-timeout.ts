/**
 * Délai de repli d'un appel sortant. Sur Vercel, `maxDuration` finissait par couper un appel muet ; hors Vercel rien ne le fait.
 * Volontairement large : les appelants qui ont un budget passent leur propre signal, plus court.
 */
export const EXTERNAL_TIMEOUT_MS = 20_000;
/** Envoi d'un fichier : le débit montant de la maison est limité. */
export const EXTERNAL_UPLOAD_TIMEOUT_MS = 120_000;

export function externalSignal(signal?: AbortSignal | null): AbortSignal {
  return signal ?? AbortSignal.timeout(EXTERNAL_TIMEOUT_MS);
}
