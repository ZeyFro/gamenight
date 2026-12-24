import { notFound, redirect } from "next/navigation";
import { V6YearRecap } from "@/components/v6/V6YearRecap";
import { pageMetadata } from "@/lib/page-title";
import { readAsMember } from "@/lib/session-member";
import { isYearRecapEnabled } from "@/lib/year-recap/config";
import { getYearRecap } from "@/lib/year-recap/service";

export const metadata = pageMetadata("Bilan de l’année");

/** `/bilan/2026`, ou `/bilan` pour l’année proposée. Éteint ou année inconnue : écran « introuvable » (servi en HTTP 200). Le récap du mois (`/recap/2026/12`) est une autre page, inchangée. */
export default async function YearRecapPage({ params, searchParams }: { params: Promise<{ year?: string }>; searchParams: Promise<{ vue?: string | string[] }> }) {
  if (!isYearRecapEnabled()) notFound();
  const [{ year }, { vue }] = await Promise.all([params, searchParams]);
  if (year !== undefined && !/^\d{4}$/.test(year)) notFound();
  const screen = await readAsMember(true, async (member) => ({ data: await getYearRecap(member, vue === "serveur" ? "serveur" : "moi", year === undefined ? undefined : Number(year)) }));
  if (screen.state !== "ok") redirect("/");
  if (!screen.data) notFound();
  return <V6YearRecap data={screen.data} />;
}
