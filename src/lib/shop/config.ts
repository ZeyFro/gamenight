/**
 * Interrupteur de la boutique tournante (V03), ÉTEINT par défaut : `SHOP_ROTATION_ENABLED=true` (exactement) l'allume ;
 * vide ou absent = éteint. Allumage dans Vercel par ChatGPT ou Maxime, jamais par un agent. Helper UNIQUE des trois PR de la
 * boutique tournante (A catalogue et rotation, B achat et inventaire, C équipement) : ne pas créer d'autre variable.
 */
export function isShopRotationEnabled(): boolean {
  return process.env.SHOP_ROTATION_ENABLED === "true";
}
