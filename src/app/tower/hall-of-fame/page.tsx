import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { getCurrentUser } from "@/lib/current-user";
import { resolveActiveCommunityId } from "@/lib/community-isolation";
import { pageMetadata } from "@/lib/page-title";
import { getTowerHallOfFame } from "@/lib/tower-season-awards";
import { isTowerSeasonAwardsEnabled } from "@/lib/tower-season-awards-rules";

export const metadata = pageMetadata("Hall of Fame The Tower");

/**
 * Hall of Fame permanent (C050) : tous les podiums de saison attribués, avec le classement figé à l'attribution.
 * Introuvable tant que `TOWER_CHALLENGES_ENABLED` et `TOWER_SEASON_AWARDS_ENABLED` ne valent pas exactement `true`.
 */
export default async function TowerHallOfFamePage() {
  if (process.env.TOWER_CHALLENGES_ENABLED !== "true" || !isTowerSeasonAwardsEnabled()) notFound();
  const user = await getCurrentUser({ recordActivity: false });
  if (!user) redirect("/");
  const communityId = await resolveActiveCommunityId(user.id);
  const result = communityId ? await getTowerHallOfFame({ userId: user.id, communityId }) : null;
  return <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
    <Link href="/tower/palmares" className="text-sm text-accent underline-offset-4 hover:underline">← Palmarès de la dernière saison</Link>
    <header>
      <h1 className="text-3xl font-bold text-foreground">Hall of Fame</h1>
      <p className="mt-2 text-muted">Les podiums de toutes les saisons terminées de ton serveur, gardés à vie, avec le classement au moment de l’attribution. Les joueurs strictement à égalité partagent la même place.</p>
    </header>
    {result?.status === "HALL" ? (result.seasons.length ? <ol className="flex flex-col gap-4" aria-label="Saisons du Hall of Fame">
      {result.seasons.map(season => <li key={season.seasonStartAt.toISOString()}>
        <Card>
          <h2 className="text-xl font-semibold text-foreground">{season.seasonName}</h2>
          <ol className="mt-3 flex flex-col gap-2">
            {season.entries.map((entry, index) => <li key={index} className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold text-foreground"><span aria-hidden="true">{entry.emoji} </span>{entry.place}. {entry.displayName}{entry.exAequo ? <span className="text-sm font-normal text-muted"> (ex æquo)</span> : null}</span>
              {entry.floors !== null ? <span className="text-sm text-muted">{entry.floors} étage(s) · {entry.difficultWins ?? 0} défi(s) difficile(s)</span> : null}
            </li>)}
          </ol>
        </Card>
      </li>)}
    </ol> : <Card><p className="text-muted">Aucun podium n’a encore été attribué. Le premier sera celui de la saison S1 · 2026-2027, à sa clôture le 1er avril 2027.</p></Card>)
      : <Card><p className="text-muted">Le Hall of Fame n’est pas disponible pour la communauté sélectionnée.</p></Card>}
  </main>;
}
