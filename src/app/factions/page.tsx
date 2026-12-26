import { notFound, redirect } from "next/navigation";
import { V6Factions } from "@/components/v6/V6Factions";
import { getCurrentUser } from "@/lib/current-user";
import { isFactionWarEnabled } from "@/lib/faction-war/config";
import { pageMetadata } from "@/lib/page-title";
import { isV6Enabled } from "@/lib/v6";
import { getFactionWarScreen } from "./reads";

export const metadata = pageMetadata("Guerre des factions");

/** Écran V6 seulement : sans le cadre V6, la page reste introuvable. */
export default async function FactionsPage() {
  if (!isFactionWarEnabled() || !isV6Enabled()) notFound();
  // La lecture n'enregistre aucune visite : comme les autres pages, celle-ci le fait par `getCurrentUser`.
  if (!(await getCurrentUser())) redirect("/");
  const screen = await getFactionWarScreen();
  if (screen.state !== "ok") redirect("/");
  return <V6Factions screen={screen} />;
}
