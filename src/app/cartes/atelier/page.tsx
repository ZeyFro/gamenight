import { notFound, redirect } from "next/navigation";
import { CartesTabs } from "@/components/cartes/CartesTabs";
import { ProfileCardsEditor } from "@/components/cartes/ProfileCardsEditor";
import styles from "@/components/cartes/Workshop.module.css";
import { WorkshopView } from "@/components/cartes/WorkshopView";
import { XpBoostPanel } from "@/components/cartes/XpBoostPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { V6CardsPage } from "@/components/v6/V6CardsPage";
import { V6Workshop } from "@/components/v6/V6Workshop";
import { getCurrentUser } from "@/lib/current-user";
import { pageMetadata } from "@/lib/page-title";
import { isCardExtrasActive } from "@/lib/tcg/config";
import { isV6Enabled } from "@/lib/v6";
import { getMyProfileCardsScreen, getWorkshopScreen, getXpBoostScreen } from "../reads";

export const metadata = pageMetadata("Atelier");

export default async function WorkshopPage() {
  const workshop = await getWorkshopScreen();
  if (workshop.state === "disabled") notFound();
  if (workshop.state !== "ok") redirect("/");
  // Boost, avatar et vitrine : absents de la page tant que `TCG_USAGES_ENABLED` est éteint.
  const [boost, profile, user] = await Promise.all([getXpBoostScreen(), getMyProfileCardsScreen(), getCurrentUser()]);
  const member = { name: user?.discordName ?? "Moi", discordAvatar: user?.discordAvatar ?? null };
  if (isV6Enabled()) {
    return (
      <V6CardsPage title="Atelier" active="/cartes/atelier">
        <V6Workshop screen={workshop} boost={boost.state === "ok" ? boost : null} profile={profile.state === "ok" ? profile : null} member={member} renderedAt={new Date()} gauge={isCardExtrasActive()} />
      </V6CardsPage>
    );
  }
  const links = [
    ["#fabriquer", "Fabriquer"], ["#recycler", "Recycler"],
    ...(boost.state === "ok" ? [["#boost", "Boost d'XP"]] : []),
    ...(profile.state === "ok" ? [["#profil", "Avatar et vitrine"]] : []),
  ];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader title="Atelier" />
      <CartesTabs active="/cartes/atelier" />
      <nav aria-label="Dans l'atelier" className={styles.jump}>{links.map(([href, label]) => <a key={href} href={href}>{label}</a>)}</nav>
      <WorkshopView screen={workshop} albumOpen={boost.state === "ok"} />
      {boost.state === "ok" && <XpBoostPanel screen={boost} renderedAt={new Date()} />}
      {profile.state === "ok" && <ProfileCardsEditor screen={profile} member={member} />}
    </div>
  );
}
