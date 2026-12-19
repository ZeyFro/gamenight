import { pageMetadata } from "@/lib/page-title";
import { ParametresView, type ParametresParams } from "../parametres/parametres-view";

export const metadata = pageMetadata("Jeux et rôles");

/** Onglet « Jeux et rôles » : style de jeu, préférences, matériel, identifiants, niveaux, Steam (rôles Discord : sous-page voisine). */
export default async function ProfilJeuxPage({ searchParams }: { searchParams: Promise<ParametresParams> }) {
  return <ParametresView params={await searchParams} group="jeux" />;
}
