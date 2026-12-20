/**
 * Texte du pourcentage d'affinité (R09), affichage seulement : la valeur calculée
 * (`PoteAffinity.percent`) et le tri ne changent pas. Même arrondi que le calcul
 * (`Math.round`), avec trois exceptions pour ne pas induire en erreur :
 * - au moins un jeu en commun mais moins de 1 % : « < 1 % » (et non « 0 % ») ;
 * - tout en commun : « 100 % » ; sinon jamais « 100 % » (≥ 99,5 % s'affiche « 99 % ») ;
 * - aucun jeu en commun ou aucun jeu : « 0 % ».
 */
export function formatAffinityPercent(commonCount: number, totalCount: number): string {
  if (totalCount <= 0 || commonCount <= 0) return "0 %";
  if (commonCount >= totalCount) return "100 %";
  const rounded = Math.round((commonCount * 100) / totalCount);
  if (rounded < 1) return "< 1 %";
  return `${Math.min(rounded, 99)} %`;
}
