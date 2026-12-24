import Link from "next/link";
import type { ReactNode } from "react";
import { openDailyChestAction, openWeeklyChestAction } from "@/app/missions/actions";
import type { MissionsScreen } from "@/app/missions/reads";
import type { ChestState, WeeklyChestView } from "@/lib/missions/chest-rules";
import type { MissionView } from "@/lib/missions/mission-service";
import { plural } from "@/lib/plural";
import { ChestCard } from "./ChestCard";
import { missionLink } from "./mission-links";
import styles from "./missions.module.css";
import { RefreshAtReset, ResetCountdown } from "./ResetCountdown";

export function MissionsView({ screen, renderedAt }: { screen: MissionsScreen; renderedAt: Date }) {
  const { daily, weekly, chests } = screen;
  const cardsOpen = chests.state === "ok";
  const all = [...daily.missions, ...weekly.missions];
  const done = countDone(all);
  return (
    <div className={styles.page}>
      <RefreshAtReset resetsAt={daily.resetsAt.getTime()} />
      <header className={styles.head}>
        <div>
          <h1>Missions</h1>
          <p>{cardsOpen ? "Termine tes missions, ouvre tes coffres, gagne des boosters." : "Tes objectifs du jour et de la semaine."}</p>
        </div>
        {all.length > 0 && <span className={styles.pill}>{done} sur {all.length} {plural(done, "terminée")}</span>}
      </header>
      <Period
        id="missions-jour" title="Aujourd’hui" period={daily} renderedAt={renderedAt} cardsOpen={cardsOpen}
        empty="Aucune mission pour toi aujourd’hui. Celles de la semaine sont juste en dessous."
        chest={chests.state === "ok" && daily.missions.length > 0 && (
          <ChestCard
            key={daily.resetsAt.getTime()} title="Coffre du jour" state={chests.daily.state} action={openDailyChestAction} cardsAvailable={chests.cardsAvailable}
            hint={dailyHint(chests.daily.state, daily.missions)}
          />
        )}
      />
      <Period
        id="missions-semaine" title="Cette semaine" period={weekly} renderedAt={renderedAt} cardsOpen={cardsOpen}
        empty="Aucune mission pour toi cette semaine."
        chest={chests.state === "ok" && chests.weekly.tiers.length > 0 && (
          <ChestCard
            // Un nouveau palier atteint repart d'un coffre fermé ; l'ouvrir ne change pas ce nombre.
            key={`${weekly.resetsAt.getTime()}-${chests.weekly.tiers.filter((tier) => tier.state !== "LOCKED").length}`}
            title="Coffre de la semaine" state={weeklyState(chests.weekly)} action={openWeeklyChestAction} cardsAvailable={chests.cardsAvailable}
            hint={weeklyHint(chests.weekly)}
          >
            <Tiers tiers={chests.weekly.tiers} />
          </ChestCard>
        )}
      />
    </div>
  );
}

function Period({ id, title, period, renderedAt, cardsOpen, empty, chest }: {
  id: string; title: string; period: MissionsScreen["daily"]; renderedAt: Date; cardsOpen: boolean; empty: string; chest: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={`${styles.panel} ${chest ? styles.withChest : ""}`}>
      <div className={styles.missions}>
        <div className={styles.periodHead}>
          <h2 id={id}>{title}</h2>
          <p>Nouvelles missions dans <ResetCountdown resetsAt={period.resetsAt.getTime()} renderedAt={renderedAt.getTime()} /></p>
        </div>
        {period.missions.length === 0
          ? <p className={styles.empty}>{empty}</p>
          : <ul className={styles.list}>{period.missions.map((mission) => <Mission key={mission.id} mission={mission} cardsOpen={cardsOpen} />)}</ul>}
      </div>
      {chest}
    </section>
  );
}

function Mission({ mission, cardsOpen }: { mission: MissionView; cardsOpen: boolean }) {
  const completed = mission.status === "COMPLETED";
  const link = completed ? null : missionLink(mission.missionType, cardsOpen);
  const labelId = `mission-${mission.id}`;
  return (
    <li className={`${styles.mission} ${completed ? styles.completed : ""}`}>
      <span className={styles.mark} aria-hidden="true">{completed ? <CheckIcon /> : <i />}</span>
      <div className={styles.missionBody}>
        <div className={styles.missionLine}>
          <h3 id={labelId}>{mission.label}</h3>
          <span className={styles.count}>{completed ? "Terminée" : `${mission.progress} / ${mission.target}`}</span>
        </div>
        <div
          className={styles.bar} role="progressbar" aria-labelledby={labelId} aria-valuemin={0} aria-valuemax={mission.target}
          aria-valuenow={mission.progress} aria-valuetext={completed ? "Terminée" : `${mission.progress} sur ${mission.target}`}
        >
          <span style={{ width: `${completed ? 100 : mission.percent}%` }} />
        </div>
        {link && <Link href={link.href} className={styles.missionLink}>{link.label} <span aria-hidden="true">→</span></Link>}
      </div>
    </li>
  );
}

const TIER_TEXT: Record<ChestState, string> = { LOCKED: "À atteindre", CLAIMABLE: "Prêt", CLAIMED: "Ouvert" };

function Tiers({ tiers }: { tiers: WeeklyChestView["tiers"] }) {
  return (
    <ol className={styles.tiers} aria-label="Paliers du coffre de la semaine">
      {tiers.map((tier) => (
        <li key={tier.tier} className={tier.state === "LOCKED" ? "" : styles.tierReached}>
          <b>Palier {tier.tier}</b>
          <span>{tier.progress} / {tier.required} {plural(tier.required, "mission")}</span>
          <span className={styles.tierState}>{tier.state === "CLAIMED" && <CheckIcon />}{TIER_TEXT[tier.state]}</span>
        </li>
      ))}
    </ol>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 8.5 6.5 12 13 4.5" />
    </svg>
  );
}

const countDone = (missions: readonly MissionView[]) => missions.filter((mission) => mission.status === "COMPLETED").length;

const remaining = (count: number) => `Encore ${count} ${plural(count, "mission")} à terminer`;

function dailyHint(state: ChestState, missions: readonly MissionView[]): string {
  if (state === "CLAIMABLE") return "Toutes tes missions du jour sont terminées.";
  if (state === "CLAIMED") return "Déjà ouvert. Le prochain arrive demain.";
  return `${remaining(missions.length - countDone(missions))} pour gagner 1 booster.`;
}

function weeklyState({ tiers }: WeeklyChestView): ChestState {
  if (tiers.some((tier) => tier.state === "CLAIMABLE")) return "CLAIMABLE";
  return tiers.every((tier) => tier.state === "CLAIMED") ? "CLAIMED" : "LOCKED";
}

function weeklyHint({ tiers, completed }: WeeklyChestView): string {
  const ready = tiers.filter((tier) => tier.state === "CLAIMABLE").length;
  if (ready > 0) return `${ready} ${plural(ready, "booster")} à récupérer.`;
  const next = tiers.find((tier) => tier.state === "LOCKED");
  if (!next) return "Tous les paliers sont ouverts. Les prochains arrivent lundi.";
  return `${remaining(next.required - completed)} pour gagner le booster du palier ${next.tier}.`;
}
