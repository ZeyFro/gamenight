/**
 * Interrupteur d'environnement du TCG (T04/T05), ÉTEINT par défaut : `TCG_ENABLED=true` l'allume (allumage dans Vercel par
 * ChatGPT, jamais par un agent). Helper UNIQUE : tout le service `src/lib/tcg/` et ses branchements aux événements existants
 * (soirée validée, présence, synchronisation Steam) passent par lui et ne font RIEN quand il est éteint.
 */
export function isTcgEnabled(): boolean {
  return process.env.TCG_ENABLED === "true";
}

/**
 * Interrupteur des USAGES des cartes (T06 : album, avatar / vitrine du profil, boosts d'XP temporaires), ÉTEINT par défaut :
 * `TCG_USAGES_ENABLED=true` (exactement) l'allume ; vide ou absent = éteint. Allumage dans Vercel par ChatGPT ou Maxime, jamais par un agent.
 * Il ne remplace PAS `TCG_ENABLED` : un service T06 n'est actif que si les DEUX sont allumés (`isTcgUsagesActive`). Helper UNIQUE
 * des trois PR de T06 (album, avatar / vitrine, boost d'XP) : ne pas créer d'autre variable.
 */
export function isTcgUsagesEnabled(): boolean {
  return process.env.TCG_USAGES_ENABLED === "true";
}

/** Vrai seulement si le TCG (`TCG_ENABLED`) ET ses usages (`TCG_USAGES_ENABLED`) sont allumés : le test à utiliser dans tout service T06. */
export function isTcgUsagesActive(): boolean {
  return isTcgEnabled() && isTcgUsagesEnabled();
}
