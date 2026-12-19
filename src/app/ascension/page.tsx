import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { levelProgress, RANKS, xpForLevel, rankForLevel, rankProgress, titleForLevel } from "@/lib/xp";
import { levelTierLabel } from "@/lib/level-tier-label";
import { Card } from "@/components/ui/Card";
import { pageMetadata } from "@/lib/page-title";
import { resolveActiveCommunityId } from "@/lib/community-isolation";
import { getMemberStats } from "@/lib/member-stats";
import { TOWER_FLOORS_RESET_NOTICE, isLaunchTextsEnabled } from "@/lib/launch-texts";
import { getTowerPersonalProgress } from "@/lib/tower-personal-progress";
import {
  TOWER_HIGH_RANKER_FLOORS,
  TOWER_HIGH_RANKER_SEASON_CHALLENGES,
  TOWER_RANKER_FLOORS,
  TOWER_RANK_PRESENTATION,
  towerRankLabel,
} from "@/lib/tower-ranks";
import { TowerRankBadge } from "@/components/TowerRankBadge";
import { plural } from "@/lib/plural";

export const metadata = pageMetadata("Ascension");

const LINKS = [
  { href: "/profil/badges", label: "Badges", description: "Tes distinctions gagnées et à débloquer." },
  { href: "/", label: "Défi hebdomadaire", description: "Retrouve l’objectif collectif de cette semaine sur l’accueil." },
  { href: "/saisons", label: "Saisons", description: "Consulte le classement et les podiums saisonniers." },
  { href: "/classement", label: "Classement", description: "Compare ta progression avec la communauté." },
];

export default async function AscensionPage() {
  const user = await getCurrentUser({ recordActivity: false });
  if (!user) redirect("/");

  const communityId = await resolveActiveCommunityId(user.id);
  const stats = communityId ? await getMemberStats(user.id, communityId) : null;
  const xp = stats?.xpLifetime ?? 0;
  const progress = levelProgress(xp);
  const rank = rankForLevel(progress.level);
  const rankStep = rankProgress(xp);
  const towerProgress = communityId
    ? await getTowerPersonalProgress({ viewerId: user.id, memberId: user.id, communityId })
    : null;

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <header>
        <p className="text-sm font-medium text-accent">Ta progression XP</p>
        <h1 className="mt-1 text-2xl font-semibold text-foreground sm:text-3xl">{levelTierLabel(progress.level)}</h1>
        <p className="mt-2 text-sm text-muted">{titleForLevel(progress.level)} · Grade {rank.name}</p>
        {isLaunchTextsEnabled() && <p className="mt-2 text-xs text-muted">{TOWER_FLOORS_RESET_NOTICE}</p>}
      </header>

      <section className="flex flex-col gap-3" aria-labelledby="xp-grades-title">
      <div className="border-l-4 border-accent pl-3">
        <h2 id="xp-grades-title" className="text-lg font-semibold text-foreground">Grades XP</h2>
        <p className="text-sm text-muted">Bronze, Argent, Or… : ils se gagnent avec l’XP de tes soirées, jamais avec les défis.</p>
      </div>
      <Card className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h3 className="font-semibold text-foreground">Prochain niveau d’XP</h3>
            <p className="text-sm text-muted">{progress.earned.toLocaleString("fr-FR")} / {progress.needed.toLocaleString("fr-FR")} XP · encore {progress.remaining.toLocaleString("fr-FR")} avant le niveau d’XP {progress.level + 1}</p>
          </div>
          <p className="text-sm tabular-nums text-muted">{Math.floor(progress.fraction * 100)} %</p>
        </div>
        <div
          role="progressbar"
          aria-label={`Progression vers le niveau d’XP ${progress.level + 1}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.floor(progress.fraction * 100)}
          className="h-3 overflow-hidden rounded-full bg-surface-hover"
        >
          <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${progress.fraction * 100}%` }} />
        </div>
        <p className="text-xs text-muted">Ton XP existante reste inchangée. Les étages de la Tour, eux, se gagnent par les défis.</p>
      </Card>

      <Card className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h3 className="font-semibold text-foreground">Grade {rank.name}</h3>
            <p className="text-sm text-muted">
              {rankStep.next && rankStep.remaining !== null
                ? `Encore ${rankStep.remaining.toLocaleString("fr-FR")} XP avant le grade ${rankStep.next.name} (${levelTierLabel(rankStep.next.minLevel)}).`
                : "Grade maximal atteint."}
            </p>
          </div>
          <p className="text-sm tabular-nums text-muted">{Math.floor(rankStep.fraction * 100)} %</p>
        </div>
        <div role="progressbar" aria-label={rankStep.next ? `Progression vers le grade ${rankStep.next.name}` : "Grade maximal"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(rankStep.fraction * 100)} className="h-3 overflow-hidden rounded-full bg-surface-hover">
          <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${rankStep.fraction * 100}%` }} />
        </div>
      </Card>

      <Card className="flex flex-col gap-3" aria-labelledby="xp-ranks-title">
        <h3 id="xp-ranks-title" className="font-semibold text-foreground">Échelle des grades XP</h3>
        <ul className="flex flex-col gap-1.5 text-sm">
          {RANKS.map((item) => (
            <li key={item.name} className="flex items-center justify-between gap-3">
              <span className={`inline-flex items-center gap-1.5 ${item.name === rank.name ? "font-semibold text-foreground" : "text-muted"}`}>
                <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${item.colorClass.split(" ")[1] ?? ""}`} />
                {item.name}
                {item.name === rank.name && <span className="text-xs text-accent">(toi)</span>}
              </span>
              <span className="text-right text-xs tabular-nums text-muted">
                Niveau {item.minLevel}+ · {xpForLevel(item.minLevel).toLocaleString("fr-FR")} XP au total
              </span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted">
          Chaque grade change la couleur de l’anneau de ton avatar ; le grade Légende y ajoute un halo lumineux pulsant. Aucun autre avantage de grade n’existe aujourd’hui.
        </p>
      </Card>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="tower-progress-title">
        <div className="border-l-4 border-foreground/30 pl-3">
          <h2 id="tower-progress-title" className="text-lg font-semibold text-foreground">Rangs The Tower</h2>
          <p className="text-sm text-muted">Irregular, Régulars, Ranker, High Ranker : ils se gagnent avec les étages des défis, pas avec l’XP.</p>
        </div>
        {towerProgress?.status === "PROGRESS" ? (
          <>
            <Card className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <TowerRankBadge rank={towerProgress.rank} />
                <span className="text-sm text-muted">
                  {towerProgress.seasonChallenges} {plural(towerProgress.seasonChallenges, "défi")} {plural(towerProgress.seasonChallenges, "validé")} cette saison
                </span>
              </div>
              <p className="text-sm text-foreground">
                {towerProgress.floorsClimbed} {plural(Number(towerProgress.floorsClimbed), "étage")} {plural(Number(towerProgress.floorsClimbed), "gagné")} avec les défis
              </p>
              <p className="text-sm text-muted">
                {towerProgress.next
                  ? `Prochain rang, ${towerRankLabel(towerProgress.next.rank)} : il reste ${[
                      Number(towerProgress.next.floorsMissing) > 0
                        ? `${towerProgress.next.floorsMissing} ${plural(Number(towerProgress.next.floorsMissing), "étage")}`
                        : "",
                      towerProgress.next.challengesMissing > 0
                        ? `${towerProgress.next.challengesMissing} ${plural(towerProgress.next.challengesMissing, "défi")} à valider sur la saison`
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" et ") || "à valider"}.`
                  : "Tu as atteint le rang le plus élevé."}
              </p>
            </Card>
            <Card className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-foreground">Échelle des rangs The Tower</h3>
              <ul className="flex flex-col gap-1.5 text-sm">
                <li className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-muted">
                    <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: TOWER_RANK_PRESENTATION.Ranker.hex }} />
                    Ranker
                  </span>
                  <span className="text-xs tabular-nums text-muted">{TOWER_RANKER_FLOORS} étages gagnés</span>
                </li>
                <li className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-muted">
                    <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: TOWER_RANK_PRESENTATION["High Ranker"].hex }} />
                    High Ranker
                  </span>
                  <span className="text-xs tabular-nums text-muted">
                    {TOWER_HIGH_RANKER_FLOORS} étages gagnés + {TOWER_HIGH_RANKER_SEASON_CHALLENGES} défis validés sur la saison en cours
                  </span>
                </li>
              </ul>
              <p className="text-xs text-muted">
                Irregular est attribué à la main par le staff, jamais par les étages. Les rangs The Tower sont cosmétiques (couleur de pastille) : aucun droit de modération, aucun rôle Discord automatique, aucun avantage de jeu.
              </p>
            </Card>
          </>
        ) : (
          <Card>
            <p className="text-sm text-muted">Les défis The Tower ne sont pas ouverts pour toi pour l’instant (fonction éteinte ou aucune communauté active).</p>
          </Card>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="tower-links-title">
        <h2 id="tower-links-title" className="font-semibold text-foreground">Poursuivre l’ascension</h2>
        {LINKS.map((item) => (
          <Link key={item.href} href={item.href} className="rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            <Card className="flex items-center justify-between gap-3 transition-colors hover:bg-surface-hover">
              <div>
                <p className="font-medium text-foreground">{item.label}</p>
                <p className="text-sm text-muted">{item.description}</p>
              </div>
              <span aria-hidden className="text-accent">→</span>
            </Card>
          </Link>
        ))}
      </section>
    </main>
  );
}
