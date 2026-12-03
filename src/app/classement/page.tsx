import { xpLevelLabel } from "@/lib/xp";
import Link from "next/link";
import { boostersEnabled } from "@/lib/booster-support";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { requireCommunityChosen } from "@/lib/community-picker";
import { getScoreboardCommunityId } from "@/lib/community-access";
import {
  getScoreboard,
  getFunLeaderboards,
  SCOREBOARD_PERIODS,
  type ScoreboardEntry,
  type ScoreboardPeriod,
} from "@/lib/scoreboard";
import { RankAvatar } from "@/components/RankAvatar";
import { TowerRankBadge } from "@/components/TowerRankBadge";
import { ColorDot } from "@/components/ColorDot";
import { PodiumSpot } from "@/components/PodiumSpot";
import { PodiumConfetti } from "@/components/PodiumConfetti";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { PullToRefresh } from "@/components/PullToRefresh";
import { Stagger, StaggerItem } from "@/components/motion";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { PageHeader } from "@/components/ui/PageHeader";
import { pageMetadata } from "@/lib/page-title";
import { formatDurationFr } from "@/lib/wallclock";
import { plural } from "@/lib/plural";
import { membersLabel } from "@/lib/group-stats-rules";
import { getGroupMemberCounts } from "@/lib/member-counts";

export const metadata = pageMetadata("Classement");

const PERIOD_LABELS: Record<ScoreboardPeriod, string> = {
  global: "Global",
  month: "Ce mois",
  week: "Cette semaine",
};

function isScoreboardPeriod(value: string | undefined): value is ScoreboardPeriod {
  return !!value && (SCOREBOARD_PERIODS as readonly string[]).includes(value);
}

/**
 * Flèche de delta de position (amélioration classement) — `null`/`0`
 * rendus différemment : `null` (périodes non-globales) n'affiche rien du
 * tout plutôt qu'un "=" qui laisserait croire à une vraie mesure de
 * stabilité sur une fenêtre qui vient de se réinitialiser.
 */
function PositionDelta({ delta }: { delta: number | null }) {
  if (delta === null) return null;
  if (delta === 0) {
    return <span className="text-xs text-faint" title="Position stable depuis 7 jours">=</span>;
  }
  const up = delta > 0;
  return (
    <span
      className={`text-xs font-medium ${up ? "text-emerald-400" : "text-destructive"}`}
      title={`${up ? "+" : ""}${delta} ${plural(Math.abs(delta), "place")} depuis 7 jours`}
    >
      {up ? "↑" : "↓"}
      {Math.abs(delta)}
    </span>
  );
}

function ScoreboardRow({
  entry,
  position,
  isMe,
}: {
  entry: ScoreboardEntry;
  position: number;
  isMe: boolean;
}) {
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <span className="flex w-6 shrink-0 flex-col items-center gap-0.5 text-center text-sm font-semibold tabular-nums text-muted">
          {position}
          <PositionDelta delta={entry.weekDeltaPosition} />
        </span>
        <RankAvatar
          src={entry.discordAvatar}
          alt={entry.discordName}
          level={entry.level}
          rank={entry.rank}
          size={44}
        />
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-2 font-medium text-foreground">
            <span className="min-w-0 truncate" title={entry.discordName}>{entry.discordName}</span>
            <ColorDot color={entry.color} />
          </p>
          <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
            {isMe && (
              <Badge tone="accent" className="shrink-0">
                Toi
              </Badge>
            )}
            <span className="truncate">
              {xpLevelLabel(entry.level)} · {entry.title} · {entry.rank.name}
            </span>
            {entry.towerRank ? <TowerRankBadge rank={entry.towerRank} className="shrink-0" /> : null}
          </p>
          {entry.masked && (
            <Link href="/guide#pseudo-injurieux" className="text-xs font-medium text-accent underline-offset-4 hover:underline">
              Signaler ce pseudo au staff
            </Link>
          )}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-semibold tabular-nums text-foreground">{entry.periodXp} XP</p>
          <p className="text-xs tabular-nums text-muted">
            {entry.sessionsPlayed} {plural(entry.sessionsPlayed, "soirée")}
          </p>
        </div>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-hover">
        <div
          className="h-full rounded-full bg-accent"
          style={{ width: `${Math.min(100, Math.max(0, entry.levelProgress * 100))}%` }}
        />
      </div>
    </Card>
  );
}

/**
 * Classement du groupe (`/classement`, PR 9/9 — dernière étape du chantier
 * XP/niveaux/rangs, cf. commentaires historiques sur `XpEvent`/`getGlobalRank`
 * qui réservaient explicitement cette page pour ici). Podium des 3
 * premiers en haut (mis en avant), tableau complet en dessous — le
 * podium reste dans la liste complète aussi (pas retiré des 3 premières
 * lignes) pour que se retrouver dans le classement reste un simple scan
 * de haut en bas, sans logique "en dehors du top 3" à comprendre.
 *
 * Filtre `?periode=` (même pattern query-param que `AdminTabs`) plutôt
 * qu'un état client : le classement est un rendu serveur simple, pas
 * besoin d'hydrater un composant client pour 3 boutons qui rechargent de
 * toute façon les données à chaque changement.
 */
export default async function ClassementPage({
  searchParams,
}: {
  searchParams: Promise<{ periode?: string; communaute?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  await requireCommunityChosen(user.id, "/classement");

  const { periode, communaute } = await searchParams;
  const period: ScoreboardPeriod = isScoreboardPeriod(periode) ? periode : "global";

  // Multi-communautés (PR4) : classement des membres d'UNE communauté
  // (`?communaute=<id>`, 404 si non membre ; sinon la communauté active).
  // `undefined` quand l'isolation est éteinte : tous les utilisateurs, comme avant.
  const communityId = await getScoreboardCommunityId(user.id, communaute);
  // Audit visuel du 23/11/2026 (A08) : le classement annonçait le nombre de lignes classées (« 8 membres ») alors que
  // l'accueil et Potes comptaient les membres actifs du serveur (« 9 »). Un seul dénominateur : `getGroupMemberCounts`.
  const [entries, funLeaderboards, memberCounts] = await Promise.all([
    getScoreboard(period, { communityId }),
    getFunLeaderboards({ communityId }),
    getGroupMemberCounts(user.id),
  ]);
  const podium = entries.slice(0, 3);
  const [first, second, third] = podium;

  return (
    <PullToRefresh>
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12 lg:max-w-6xl">
      <PageHeader
        eyebrow="La communauté"
        title="Classement"
        description={`Qui domine le groupe : ${membersLabel(memberCounts.members)} du serveur, toi compris.`}
        actions={boostersEnabled() ? (
          <Link href="/soutiens" className="gn-touch-target relative inline-flex items-center rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted transition-colors hover:text-foreground">
            💜 Mur des soutiens →
          </Link>
        ) : undefined}
      />

      <div className="lg:w-fit">
        <SegmentedControl
          groupId="classement-periode"
          activeKey={period}
          options={SCOREBOARD_PERIODS.map((p) => ({
            key: p,
            label: PERIOD_LABELS[p],
            href: `/classement?periode=${p}`,
          }))}
        />
      </div>

      {entries.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">Personne dans le groupe pour l&apos;instant.</p>
        </Card>
      ) : (
        // Podium à gauche, liste complète à droite sur desktop — le podium
        // reste "sticky" visuellement en haut de sa colonne pendant qu'on
        // scrolle la liste complète.
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,320px)_1fr] lg:items-start">
          {podium.length > 0 && (
            <div className="podium-glow-bg relative flex items-end justify-center gap-3 rounded-2xl p-4 sm:gap-6 lg:sticky lg:top-4">
              <PodiumConfetti />
              {second && <PodiumSpot entry={second} place={2} />}
              {first && <PodiumSpot entry={first} place={1} />}
              {third && <PodiumSpot entry={third} place={3} />}
            </div>
          )}

          <Stagger className="flex flex-col gap-3">
            {entries.map((entry, index) => (
              <StaggerItem key={entry.userId}>
                <ScoreboardRow
                  entry={entry}
                  position={index + 1}
                  isMe={entry.userId === user.id}
                />
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card className="p-4">
          <h2 className="font-semibold text-foreground">Temps de jeu par jeu</h2>
          <p className="mt-1 text-xs text-muted">Minutes déclarées par la communauté, cumulées — ce n’est pas un nombre de soirées.</p>
          {funLeaderboards.gamesByPlayTime.length ? (
            <ol className="mt-3 space-y-2 text-sm">
              {funLeaderboards.gamesByPlayTime.map((game, index) => (
                <li key={game.gameId} className="flex justify-between gap-3">
                  <span className="truncate text-foreground">{index + 1}. {game.name}</span>
                  <span className="shrink-0 tabular-nums text-muted">{formatDurationFr(game.totalPlayMinutes * 60_000)}</span>
                </li>
              ))}
            </ol>
          ) : <p className="mt-3 text-sm text-muted">Aucune durée déclarée.</p>}
        </Card>
        <Card className="p-4">
          <h2 className="font-semibold text-foreground">Soirées terminées par jeu</h2>
          <p className="mt-1 text-xs text-muted">Nombre de soirées terminées où le jeu a été retenu, cumulé.</p>
          {funLeaderboards.gamesByPlayCount.length ? (
            <ol className="mt-3 space-y-2 text-sm">
              {funLeaderboards.gamesByPlayCount.map((game, index) => (
                <li key={game.gameId} className="flex justify-between gap-3">
                  <span className="truncate text-foreground">{index + 1}. {game.name}</span>
                  <span className="shrink-0 tabular-nums text-muted">{game.playCount} {plural(game.playCount, "soirée")}</span>
                </li>
              ))}
            </ol>
          ) : <p className="mt-3 text-sm text-muted">Aucune soirée terminée.</p>}
        </Card>
        <Card className="p-4">
          <h2 className="font-semibold text-foreground">Joueurs les plus réguliers</h2>
          <p className="mt-1 text-xs text-muted">Série active, activité dans les dernières 24 heures.</p>
          {funLeaderboards.playersByStreak.length ? (
            <ol className="mt-3 space-y-2 text-sm">
              {funLeaderboards.playersByStreak.map((player, index) => (
                <li key={player.userId} className="flex justify-between gap-3">
                  <span className="truncate text-foreground">{index + 1}. {player.discordName}</span>
                  <span className="shrink-0 tabular-nums text-muted">{player.streakCount} j</span>
                </li>
              ))}
            </ol>
          ) : <p className="mt-3 text-sm text-muted">Aucune série active.</p>}
        </Card>
      </div>
    </div>
    </PullToRefresh>
  );
}
