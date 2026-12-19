import { z } from "zod";

/**
 * Config PC facultative sur le profil (retour utilisateur 16/12, point 8). Tous les champs sont du texte
 * libre optionnel : aucun n'est obligatoire. Longueurs alignées sur la migration (`UserPcConfig`).
 */
export const pcConfigSchema = z.object({
  cpu: z.string().trim().max(120).transform((value) => (value === "" ? null : value)).nullable(),
  gpu: z.string().trim().max(120).transform((value) => (value === "" ? null : value)).nullable(),
  ram: z.string().trim().max(120).transform((value) => (value === "" ? null : value)).nullable(),
  peripherals: z.string().trim().max(500).transform((value) => (value === "" ? null : value)).nullable(),
});

export interface PcConfigData {
  cpu: string | null;
  gpu: string | null;
  ram: string | null;
  peripherals: string | null;
}

/** Au moins un champ renseigné : condition d'affichage sur le profil public. */
export function hasPcConfig(config: PcConfigData | null | undefined): config is PcConfigData {
  if (!config) return false;
  return config.cpu !== null || config.gpu !== null || config.ram !== null || config.peripherals !== null;
}
