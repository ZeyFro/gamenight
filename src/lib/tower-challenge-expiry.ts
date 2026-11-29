import { msUntilSoloChallengeAvailable } from "@/lib/tower-challenge-rules";

/**
 * Expiration PARESSEUSE des défis : aucun état « expiré » en base (`TowerChallengeAttemptStatus`), une tentative reste ASSIGNED après son
 * échéance. Toute vue joueur compare `expiresAt` à l'heure courante avec cette fonction (même règle que les preuves, la mesure Steam et le
 * remplacement : `expiresAt > maintenant`). À l'instant exact de l'échéance, le défi est expiré.
 */
export function isChallengeExpired(attempt: { status: string; expiresAt: Date }, now: Date): boolean {
  return attempt.status === "ASSIGNED" && attempt.expiresAt.getTime() <= now.getTime();
}

const parisFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });

/** Message d'un défi solo expiré : le prochain défi suit la règle de 12 h depuis la dernière attribution (`msUntilSoloChallengeAvailable`). */
export function expiredSoloChallengeMessage(lastAssignedAt: Date, now: Date): string {
  const wait = msUntilSoloChallengeAvailable(lastAssignedAt, now);
  if (wait <= 0) return "Ton prochain défi est disponible : choisis-en un avec /tower defi sur Discord.";
  return `Ton prochain défi est disponible à partir du ${parisFormat.format(new Date(now.getTime() + wait))} (Paris), 12 heures après le précédent.`;
}
