import { notFound, redirect } from "next/navigation";
import { BoosterRoom } from "@/components/cartes/BoosterRoom";
import { CartesTabs } from "@/components/cartes/CartesTabs";
import { PageHeader } from "@/components/ui/PageHeader";
import { getCurrentUser } from "@/lib/current-user";
import { pageMetadata } from "@/lib/page-title";
import { getBoosterScreen } from "./reads";

export const metadata = pageMetadata("Boosters");

export default async function BoostersPage() {
  const screen = await getBoosterScreen();
  if (screen.state === "disabled") notFound();
  if (screen.state !== "ok") redirect("/");
  const user = await getCurrentUser({ recordActivity: false });

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader title="Boosters" />
      <CartesTabs active="/cartes" />
      <BoosterRoom screen={screen} soundEnabled={user?.soundEnabled ?? true} />
    </div>
  );
}
