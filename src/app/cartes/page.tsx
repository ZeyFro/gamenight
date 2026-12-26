import { notFound, redirect } from "next/navigation";
import { BoosterRoom } from "@/components/cartes/BoosterRoom";
import { CartesTabs } from "@/components/cartes/CartesTabs";
import { PageHeader } from "@/components/ui/PageHeader";
import { V6Pity } from "@/components/v6/V6CardExtras";
import { V6CardsPage } from "@/components/v6/V6CardsPage";
import { getCurrentUser } from "@/lib/current-user";
import { pageMetadata } from "@/lib/page-title";
import { isBoosterSpectacleEnabled } from "@/lib/spectacle-flags";
import { isV6Enabled } from "@/lib/v6";
import { getBoosterScreen, getPityScreen } from "./reads";

export const metadata = pageMetadata("Boosters");

export default async function BoostersPage() {
  const screen = await getBoosterScreen();
  if (screen.state === "disabled") notFound();
  if (screen.state !== "ok") redirect("/");
  const [user, pity] = await Promise.all([getCurrentUser(), getPityScreen()]);

  const room = <BoosterRoom screen={screen} renderedAt={new Date()} soundEnabled={user?.soundEnabled ?? true} spectacle={isBoosterSpectacleEnabled()} />;
  if (isV6Enabled()) {
    return (
      <V6CardsPage title="Boosters" active="/cartes">
        {room}
        {pity.state === "ok" && <V6Pity since={pity.since} target={pity.target} />}
      </V6CardsPage>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader title="Boosters" />
      <CartesTabs active="/cartes" />
      {room}
    </div>
  );
}
