import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { toggleSoundEnabled } from "@/app/profil/actions";
import { AppearanceForm } from "@/app/apparence/AppearanceForm";
import { AppStyleForm } from "@/app/apparence/AppStyleForm";
import { MotionToggle } from "@/components/app/MotionBackground";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { APPEARANCE_COLORS, SEASONAL_COLORS } from "@/lib/appearance";
import { readAppearance, readAppStyle } from "@/lib/appearance-server";
import { getCurrentUser } from "@/lib/current-user";
import { pageMetadata } from "@/lib/page-title";
import { getSeasonalTheme } from "@/lib/seasonal-theme";
import { isV6Enabled } from "@/lib/v6";

export const metadata = pageMetadata("Apparence");

export default async function ApparencePage() {
  const appearance = await readAppearance();
  if (!appearance) notFound();
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const appStyle = await readAppStyle();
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
        {appStyle && (
          <section aria-labelledby="themes" className="lg:col-span-2">
            <Card className="flex flex-col gap-4">
              <h2 id="themes" className="text-xl font-bold">Thèmes et célébrations</h2>
              <AppStyleForm initial={appStyle} soundEnabled={user.soundEnabled} xpBar={isV6Enabled()} />
              <p className="text-sm text-muted">Gratuit, et gardé sur cet appareil. Les sons se coupent avec le bouton « Couper les sons ».</p>
            </Card>
          </section>
        )}
      </div>
    </div>
  );
}
