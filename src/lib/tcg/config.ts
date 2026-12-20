/**
 * Interrupteur d'environnement du TCG (T04/T05), ÉTEINT par défaut : `TCG_ENABLED=true` l'allume (allumage dans Vercel par
 * ChatGPT, jamais par un agent). Helper UNIQUE : tout le service `src/lib/tcg/` et ses branchements aux événements existants
 * (soirée validée, présence, synchronisation Steam) passent par lui et ne font RIEN quand il est éteint.
 */
export function isTcgEnabled(): boolean {
  return process.env.TCG_ENABLED === "true";
}

/**
 * T05 : doublons. VALEURS DU CAHIER (« chiffres à ajuster après tests »), uniques sources de vérité pour le recyclage et la
 * fabrication. Les fragments sont comptés PAR RARETÉ (`FragmentBalance`) : recycler une épique donne des fragments épiques, qui
 * ne servent qu'à fabriquer une épique. Mythique et Sommet n'existent pas dans le schéma (`CardRarity`) et n'ont aucune entrée ici :
 * ni recyclables ni fabricables, même le jour où l'énumération les portera (toute rareté absente de ces tables est refusée).
 */
export const FRAGMENTS_PER_RECYCLED_COPY = {
  COMMON: 1,
  RARE: 5,
  EPIC: 20,
  LEGENDARY: 100,
} as const;

/** Coût de fabrication d'UNE carte précise, en fragments de sa rareté : 10 fois le recyclage. */
export const CRAFT_COST_MULTIPLIER = 10;
export const FRAGMENTS_TO_CRAFT = {
  COMMON: FRAGMENTS_PER_RECYCLED_COPY.COMMON * CRAFT_COST_MULTIPLIER,
  RARE: FRAGMENTS_PER_RECYCLED_COPY.RARE * CRAFT_COST_MULTIPLIER,
  EPIC: FRAGMENTS_PER_RECYCLED_COPY.EPIC * CRAFT_COST_MULTIPLIER,
  LEGENDARY: FRAGMENTS_PER_RECYCLED_COPY.LEGENDARY * CRAFT_COST_MULTIPLIER,
} as const;

/** Échanges (conception seulement, pas encore codés) : 3 par joueur et par jour. */
export const TRADES_PER_DAY_CAP = 3;
