import Link from "next/link";
import { after } from "next/server";
import { syncMemberIrregularNow } from "@/lib/booster-support";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { getCurrentUser } from "@/lib/current-user";
import { resolveActiveCommunityId } from "@/lib/community-isolation";
import { pageMetadata } from "@/lib/page-title";
import { getTowerSeasonPodium } from "@/lib/tower-season-podium";
import { getTowerPersonalProgress } from "@/lib/tower-personal-progress";
import { towerRankLabel, type TowerRankStep } from "@/lib/tower-ranks";
import { TowerRankBadge } from "@/components/TowerRankBadge";
import { getTowerTeamStandings } from "@/lib/tower-team-standings";
import { getTowerWeeklyRecap } from "@/lib/tower-weekly-recap";
import type { TowerTeamStanding } from "@/lib/tower-team-standings-rules";
import { TeamBadge } from "@/app/equipes/TeamBadge";
import { isTowerSeasonAwardsEnabled } from "@/lib/tower-season-awards-rules";
import { pastSeasonHeading } from "@/lib/tower-challenge-seasons";
import { isReadOnlyMode } from "@/lib/read-only";

export const metadata = pageMetadata("Palmarès The Tower");

function nextRankText(next: TowerRankStep): string {
  const floors = next.floorsMissing === "0" ? null : `${next.floorsMissing} étage(s) à gagner`;
  const challenges = next.challengesMissing > 0 ? `${next.challengesMissing} défi(s) validé(s) sur la saison en cours` : null;
  return `Prochain rang, ${towerRankLabel(next.rank)} : encore ${[floors, challenges].filter(Boolean).join(" et ")}.`;
}

export default async function TowerSeasonPodiumPage() {
  const user = await getCurrentUser({ recordActivity: false });
  if (!user) redirect("/");
  const communityId = await resolveActiveCommunityId(user.id);
  // C008 : relit le rôle Irregular après la réponse (au plus toutes les 5 min) ; distinct du rang E02.
  if (!isReadOnlyMode()) after(() => syncMemberIrregularNow({ userId: user.id }));
  const result = communityId ? await getTowerSeasonPodium({ userId: user.id, communityId }) : null;
  const progress = communityId ? await getTowerPersonalProgress({ viewerId: user.id, memberId: user.id, communityId }) : null;
  const teams = communityId ? await getTowerTeamStandings({ userId: user.id, communityId }) : null;
  const weekly = communityId ? await getTowerWeeklyRecap({ userId: user.id, communityId }) : null;
  const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });
  return <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
    <Link href="/tower" className="text-sm text-accent underline-offset-4 hover:underline">← The Tower</Link>
    <header>
      <h1 className="text-3xl font-bold text-foreground">Palmarès de la dernière saison</h1>
      <p className="mt-2 text-muted">Saison terminée, distincte de la saison en cours affichée sur l’accueil et dans The Tower. Les trois premières places parmi les membres actifs de ton serveur ; les joueurs strictement à égalité partagent la même place.</p>
    </header>
    {weekly?.status === "RECAP" ? <Card>
      <h2 className="text-xl font-semibold text-foreground">La semaine à The Tower</h2>
      <p className="mt-2 text-sm text-muted">Les 7 derniers jours, parmi les membres actifs de ton serveur.</p>
      {weekly.recap.totalWins ? <>
        <p className="mt-2 text-muted">{weekly.recap.totalWins} défi(s) validé(s) · {weekly.recap.totalFloors} étage(s) remporté(s)</p>
        <h3 className="mt-4 font-semibold text-foreground">Joueurs les plus actifs</h3>
        <ol className="mt-2 flex flex-col gap-1" aria-label="Joueurs les plus actifs de la semaine">
          {weekly.recap.activePlayers.map((player, index) => <li key={player.userId} className="flex justify-between gap-3 text-sm">
            <span className="text-foreground">{index + 1}. {player.displayName}</span>
            <span className="whitespace-nowrap text-muted">{player.wins} défi(s) · {player.floors} étage(s)</span>
          </li>)}
        </ol>
      </> : <p className="mt-2 text-muted">Aucun défi validé cette semaine : le prochain est peut-être le tien.</p>}
    </Card> : null}
    {progress?.status === "PROGRESS" ? <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-foreground">Ta progression</h2>
        <TowerRankBadge rank={progress.rank} />
      </div>
      <p className="mt-2 text-muted">{progress.floorsClimbed} étage(s) gagné(s) avec les défis · {progress.seasonChallenges} défi(s) validé(s) cette saison</p>
      <p className="mt-2 text-sm text-muted">{progress.next ? nextRankText(progress.next) : "Tu as atteint le rang le plus élevé."}</p>
      <p className="mt-2 text-sm text-muted">Le rang dépend uniquement des étages gagnés avec les défis, jamais de l’XP. Régulier au départ, Ranker à 15 étages, High Ranker à 50 avec 5 défis réussis cette saison, Irrégulier à 100, Examinateur à 175, Gardien à 275 et Grande Famille à 400. King of the Tower est réservé à Maxime. Aucun grade ne donne de droit de modération.</p>
    </Card> : null}
    {result?.status === "PODIUM" ? <>
      <Card>
        <h2 className="text-xl font-semibold text-foreground">{pastSeasonHeading(result.season.name)}</h2>
        <p className="mt-2 text-sm text-muted">À partir du {date.format(result.season.startAt)}, jusqu’au {date.format(new Date(result.season.endAt.getTime() - 1))} inclus, heure de Paris.</p>
        <p className="mt-2 text-sm text-muted">Départage : étages remportés, puis défis difficiles réussis, puis premier joueur arrivé à ce total.</p>
        {isTowerSeasonAwardsEnabled() ? <p className="mt-2 text-sm"><Link href="/tower/hall-of-fame" className="text-accent underline-offset-4 hover:underline">Panthéon : les podiums de toutes les saisons</Link></p> : null}
        {result.canReview ? <p className="mt-2 text-sm"><Link href="/admin/tower-palmares" className="text-accent underline-offset-4 hover:underline">Proposition de palmarès (administration)</Link></p> : null}
      </Card>
      {result.entries.length ? <ol className="flex flex-col gap-4" aria-label="Podium de la saison terminée">
        {result.entries.map((entry, index) => <li key={index}>
          <Card>
            <h3 className="text-lg font-semibold text-foreground"><span aria-hidden="true">{["🥇", "🥈", "🥉"][entry.rank - 1]} </span>{entry.rank}. {entry.displayName}{entry.exAequo ? <span className="text-sm font-normal text-muted"> (ex æquo)</span> : null}</h3>
            <p className="mt-2 text-muted">{entry.rewardFloors} étage(s) remporté(s) · {entry.difficultWins} défi(s) difficile(s) réussi(s)</p>
          </Card>
        </li>)}
      </ol> : <Card><p className="text-muted">Aucune récompense créditée aux membres actifs pendant cette saison.</p></Card>}
    </> : <Card><p className="text-muted">Le palmarès n’est pas disponible pour la communauté sélectionnée.</p></Card>}
    {teams?.status === "STANDINGS" ? <Card>
      <h2 className="text-xl font-semibold text-foreground">Classement des familles</h2>
      <p className="mt-2 text-sm text-muted">Étages remportés avec les défis de famille validés. Départage : défis validés, puis première famille arrivée à ce total. Seules les familles qui ont encore un membre actif sont classées.</p>
      <TeamStandingList title={teams.season.name} teams={teams.seasonTeams} />
      <TeamStandingList title="Depuis toujours" teams={teams.allTimeTeams} />
    </Card> : null}
  </main>;
}

function TeamStandingList({ title, teams }: { title: string; teams: readonly TowerTeamStanding[] }) {
  return <section className="mt-4" aria-label={`Classement des familles : ${title}`}>
    <h3 className="font-semibold text-foreground">{title}</h3>
    {teams.length ? <ol className="mt-2 flex flex-col gap-1">
      {teams.map(team => <li key={team.teamId} className="flex justify-between gap-3 text-sm">
        <span className="text-foreground">{team.rank}. <TeamBadge color={team.color} emblem={team.emblem} />{team.name}{team.exAequo ? <span className="text-muted"> (ex æquo)</span> : null}</span>
        <span className="whitespace-nowrap text-muted">{team.floors} étage(s) · {team.wins} défi(s)</span>
      </li>)}
    </ol> : <p className="mt-2 text-sm text-muted">Aucun défi de famille validé.</p>}
  </section>;
}
