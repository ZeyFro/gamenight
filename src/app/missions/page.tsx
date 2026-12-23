import { notFound, redirect } from "next/navigation";
import { MissionsView } from "@/components/missions/MissionsView";
import { getCurrentUser } from "@/lib/current-user";
import { isMissionsEnabled } from "@/lib/missions/config";
import { pageMetadata } from "@/lib/page-title";
import { getMissionsScreen } from "./reads";

export const metadata = pageMetadata("Missions");

export default async function MissionsPage() {
  if (!isMissionsEnabled()) notFound();
  // La lecture n'enregistre aucune visite : comme les autres pages, celle-ci le fait par `getCurrentUser`.
  if (!(await getCurrentUser())) redirect("/");
  const screen = await getMissionsScreen();
  if (screen.state === "disabled") notFound();
  if (screen.state !== "ok") redirect("/");
  return <MissionsView screen={screen} renderedAt={new Date()} />;
}
