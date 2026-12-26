import { notFound, redirect } from "next/navigation";
import { V6Pass } from "@/components/v6/V6Pass";
import { getCurrentUser } from "@/lib/current-user";
import { pageMetadata } from "@/lib/page-title";
import { isSeasonPassEnabled } from "@/lib/season-pass/config";
import { isV6Enabled } from "@/lib/v6";
import { getSeasonPassScreen } from "./reads";

export const metadata = pageMetadata("Pass de saison");

/** Écran V6 seulement : sans le cadre V6, la page reste introuvable. */
export default async function SeasonPassPage() {
  if (!isSeasonPassEnabled() || !isV6Enabled()) notFound();
  // La lecture n'enregistre aucune visite : comme les autres pages, celle-ci le fait par `getCurrentUser`.
  if (!(await getCurrentUser())) redirect("/");
  const screen = await getSeasonPassScreen();
  if (screen.state !== "ok") redirect("/");
  return <V6Pass screen={screen} />;
}
