import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { toggleSoundEnabled } from "@/app/profil/actions";
import { AppearanceForm } from "@/app/apparence/AppearanceForm";
import { MotionToggle } from "@/components/app/MotionBackground";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { APPEARANCE_COLORS, SEASONAL_COLORS } from "@/lib/appearance";
import { readAppearance } from "@/lib/appearance-server";
import { getCurrentUser } from "@/lib/current-user";
import { pageMetadata } from "@/lib/page-title";
import { getSeasonalTheme } from "@/lib/seasonal-theme";

export const metadata = pageMetadata("Apparence");

export default async function ApparencePage() {
  const appearance = await readAppearance();
  if (!appearance) notFound();
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const season = getSeasonalTheme(new Date());
  const colors = season ? [...APPEARANCE_COLORS, { label: "Couleur de saison", value: SEASONAL_COLORS[season] }] : APPEARANCE_COLORS;
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-7 sm:px-6">
      <PageHeader title="Apparence" />
      <div className="grid items-start gap-5 lg:grid-cols-[1.45fr_1fr]">
        <section aria-labelledby="ambiance">
          <Card className="flex flex-col gap-4">
            <h2 id="ambiance" className="text-xl font-bold">Ambiance</h2>
            <AppearanceForm initial={appearance} colors={colors} />
            <p className="text-sm text-muted">Ton choix est gardé sur cet appareil.</p>
          </Card>
        </section>
        <section aria-labelledby="mouvement">
          <Card className="flex flex-col gap-4">
            <h2 id="mouvement" className="text-xl font-bold">Mouvement et son</h2>
            <div><MotionToggle className="gn-chip-button" /></div>
            <form action={toggleSoundEnabled}>
              <Button type="submit" fullWidthOnMobile>{user.soundEnabled ? "Couper les sons" : "Activer les sons"}</Button>
            </form>
            <Link href="/profil/parametres" className="text-sm font-semibold text-accent underline">Tous les réglages</Link>
          </Card>
        </section>
      </div>
    </div>
  );
}
