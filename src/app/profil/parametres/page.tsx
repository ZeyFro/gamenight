import { redirect } from "next/navigation";
import { pageMetadata } from "@/lib/page-title";
import { JEUX_PARAM_KEYS, ParametresView, type ParametresParams } from "./parametres-view";

export const metadata = pageMetadata("Réglages");

/**
 * Onglet « Réglages » du profil. Les anciens retours d’actions et de Steam (`?steam=…`, `?gouts=…`, `?style=…`) pointent
 * encore ici : s’ils concernent un bloc de l’onglet « Jeux et rôles », on y redirige en gardant la requête.
 */
export default async function ProfilParametresPage({ searchParams }: { searchParams: Promise<ParametresParams> }) {
  const params = await searchParams;
  const gameKeys = JEUX_PARAM_KEYS.filter((key) => params[key] !== undefined);
  if (gameKeys.length > 0) {
    const query = new URLSearchParams();
    for (const key of gameKeys) query.set(key, params[key] as string);
    redirect(`/profil/jeux?${query.toString()}`);
  }
  return <ParametresView params={params} group="reglages" />;
}
