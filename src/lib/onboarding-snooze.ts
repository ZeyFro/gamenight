/** « Plus tard » de l'écran de première connexion : masqué 3 jours (décision de Maxime, 28/11/2026), stocké dans le navigateur (aucune migration). */
export const ONBOARDING_SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

export function onboardingSnoozeKey(userId: string): string {
  return `gn:onboarding-snooze:${userId}`;
}

/** Valeur à stocker : l'instant du clic (ms epoch). */
export function snoozeValue(now: number): string {
  return String(now);
}

/**
 * Vrai tant que le clic « Plus tard » date de moins de 3 jours. Une valeur absente, illisible ou datée du futur (horloge modifiée)
 * ne masque rien : l'écran réapparaît. Le masquage ne s'applique qu'à un profil incomplet, l'appelant n'affiche rien sinon.
 */
export function isOnboardingSnoozed(raw: string | null | undefined, now: number): boolean {
  if (!raw || !/^\d{1,15}$/.test(raw)) return false;
  const dismissedAt = Number(raw);
  if (dismissedAt > now) return false;
  return now - dismissedAt < ONBOARDING_SNOOZE_MS;
}
