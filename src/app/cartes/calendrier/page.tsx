import { notFound, redirect } from "next/navigation";
import { formatDay } from "@/components/cartes/album-format";
import { V6CardsPage } from "@/components/v6/V6CardsPage";
import "@/components/v6/v6-complements.css";
import { pageMetadata } from "@/lib/page-title";
import { isV6Enabled } from "@/lib/v6";
import { getReleaseScreen } from "../reads";

export const metadata = pageMetadata("Prochaines cartes");

export default async function ReleasesPage() {
  // Écran V6 seulement : aucune version pour l'ancienne présentation.
  if (!isV6Enabled()) notFound();
  const screen = await getReleaseScreen();
  if (screen.state === "disabled") notFound();
  if (screen.state !== "ok") redirect("/");
  return (
    <V6CardsPage title="Prochaines cartes" active="/cartes/calendrier">
      <section className="gn-card v6-card" aria-label="Sorties à venir">
        {screen.releases.length === 0 ? <p className="v6-empty">Rien d’annoncé pour l’instant.</p> : (
          <ul className="v6-releases">
            {screen.releases.map(({ title, kind, date }) => (
              <li key={kind + title}>
                <span><b>{title}</b><small>{kind === "game" ? "Nouveau jeu" : "Nouvelles cartes"}</small></span>
                {date ? <time dateTime={date}>{formatDay(new Date(`${date}T12:00:00Z`))}</time> : <span className="v6-release-soon">Bientôt</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </V6CardsPage>
  );
}
