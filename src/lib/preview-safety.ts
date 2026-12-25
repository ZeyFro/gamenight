import { isReadOnlyMode } from "@/lib/read-only";

type Env = Record<string, string | undefined>;

/**
 * Instance ISOLÉE : aucune tâche planifiée ni aucun envoi sortant (webhook et bot Discord, MP, notifications push, worker vocal).
 * Ne jamais compter sur les seuls interrupteurs de fonctionnalité pour isoler une instance.
 *
 * - Sur Vercel (`VERCEL_ENV` présent) : seule une Preview est isolée. `GAMENIGHT_RUNTIME_MODE` n'y est pas lu.
 * - Hors Vercel (serveur maison) : `GAMENIGHT_RUNTIME_MODE` absent = comportement historique ; `primary` = instance qui envoie ;
 *   `isolated`, vide ou toute autre valeur = isolée (échec fermé sur une faute de frappe).
 *
 * - `READ_ONLY_MODE=true` (H03, pause) : isolée partout, y compris en Production.
 *
 * Le nom est historique : tous les appels existants l'utilisent.
 */
export function isVercelPreview(env: Env = process.env): boolean {
  if (isReadOnlyMode(env)) return true;
  if (env.VERCEL_ENV) return env.VERCEL_ENV === "preview";
  return env.GAMENIGHT_RUNTIME_MODE !== undefined && env.GAMENIGHT_RUNTIME_MODE !== "primary";
}
