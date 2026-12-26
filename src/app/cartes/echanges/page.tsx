import { notFound, redirect } from "next/navigation";
import { V6CardsPage } from "@/components/v6/V6CardsPage";
import { V6Trades } from "@/components/v6/V6Trades";
import { pageMetadata } from "@/lib/page-title";
import { isV6Enabled } from "@/lib/v6";
import { getTradeScreen } from "../reads";

export const metadata = pageMetadata("Échanges");

export default async function TradesPage() {
  // Écran V6 seulement : aucune version pour l'ancienne présentation.
  if (!isV6Enabled()) notFound();
  const screen = await getTradeScreen();
  if (screen.state === "disabled") notFound();
  if (screen.state !== "ok") redirect("/");
  return <V6CardsPage title="Échanges" active="/cartes/echanges"><V6Trades screen={screen} /></V6CardsPage>;
}
