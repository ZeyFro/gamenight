import type { ReactNode } from "react";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { TowerChallengeCard } from "@/components/tower/TowerChallengeCard";
import { SESSION_STATUS_LABELS } from "@/lib/session-status";
import { towerProofRuleNotice } from "@/lib/tower-challenge-categories";
import { levelTierLabel } from "@/lib/level-tier-label";
import { formatDateTimeFr } from "@/lib/wallclock";
import { plural } from "@/lib/plural";
import { instantSessionPrefillHref } from "@/lib/tonight-rules";
import { formatWhatsNewDate, isWhatsNewRecent } from "@/lib/home-whats-new-format";
import { WhatsNewSeenMarker } from "@/components/app/WhatsNewSeenMarker";

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <Card className="flex flex-col gap-3">
        <h2 id={id} className="text-lg font-semibold text-foreground">{title}</h2>
        {children}
      </Card>
    </section>
  );
}

export interface HomeNextSession {
  id: string;
  date: Date;
  status: keyof typeof SESSION_STATUS_LABELS;
  gameName: string | null;
  proposalCount: number;
}

/** Bloc 1 : la prochaine soirée, ou à défaut le lancement d'une partie instantanée (voie « Jouer maintenant »). */
export function HomeTonightBlock({ next }: { next: HomeNextSession | null }) {
  if (!next) {
    return (
      <Block id="home-tonight" title="Ce soir">
        <p className="text-sm text-muted">Aucune soirée prévue. Lance une partie et invite les potes maintenant.</p>
        <ButtonLink href="/jouer-maintenant" prefetch={false} variant="primary" className="self-start">
          Lancer maintenant
        </ButtonLink>
      </Block>
    );
  }
  const status = SESSION_STATUS_LABELS[next.status];
  return (
    <Block id="home-tonight" title="Ce soir">
      <Link href={`/sessions/${next.id}`} className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-foreground first-letter:uppercase">{formatDateTimeFr(next.date)}</p>
          <p className="mt-1 truncate text-sm text-muted">
            {next.gameName ?? `${next.proposalCount} ${plural(next.proposalCount, "proposition")}`}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${status.className}`}>{status.label}</span>
      </Link>
    </Block>
  );
}

/** Prochaine soirée au-delà de la fenêtre « Ce soir », libellée séparément. */
export function HomeUpcomingSessionBlock({ next }: { next: HomeNextSession | null }) {
  if (!next) return null;
  const status = SESSION_STATUS_LABELS[next.status];
  return (
    <Block id="home-upcoming-session" title="Prochaine soirée">
      <Link href={`/sessions/${next.id}`} className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-foreground first-letter:uppercase">{formatDateTimeFr(next.date)}</p>
          <p className="mt-1 truncate text-sm text-muted">
            {next.gameName ?? `${next.proposalCount} ${plural(next.proposalCount, "proposition")}`}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${status.className}`}>{status.label}</span>
      </Link>
    </Block>
  );
}

export type HomeAvailability =
  | { mode: "tonight"; planned?: { id: string; discordName: string }[]; plannedStarts?: Map<string, string | null>; players: { game: string; gameId: string; players: { id: string; name: string }[] }[]; iAmAvailable: boolean }
  | { mode: "week"; availableCount: number; totalUsers: number };

/**
 * Bloc 2 : qui est dispo ce soir. « Qui joue ce soir ? » (`/ce-soir`) quand elle est ouverte,
 * sinon le compte de la soirée du jour dans les dispos de la semaine (`/disponibilites`).
 */
export function HomeAvailabilityBlock({ availability, viewerId }: { availability: HomeAvailability; viewerId?: string }) {
  if (availability.mode === "week") {
    const { availableCount, totalUsers } = availability;
    return (
      <Block id="home-availability" title="Qui est dispo ce soir">
        <p className="text-sm text-muted">
          {availableCount === 0
            ? "Personne ne s’est encore déclaré dispo ce soir."
            : `${availableCount} ${plural(availableCount, "membre")} sur ${totalUsers} ${plural(availableCount, "dispo")} ce soir.`}
        </p>
        <ButtonLink href="/disponibilites" prefetch={false} variant="primary" className="self-start">
          Je suis dispo
        </ButtonLink>
      </Block>
    );
  }
  const total = availability.players.reduce((sum, group) => sum + group.players.length, 0);
  return (
    <Block id="home-availability" title="Qui est dispo ce soir">
      {!!availability.planned?.length && (
        <p className="text-sm">Planning · {availability.planned.map((p) => p.discordName).join(", ")}</p>
      )}
      {total === 0 && !availability.planned?.length ? (
        <p className="text-sm text-muted">Personne ne s’est encore déclaré dispo ce soir.</p>
      ) : total > 0 && (
        <ul aria-label="Disponibilités déclarées" className="flex flex-col gap-1 text-sm">
          {availability.players.map((group) => (
            <li key={group.game} className="min-w-0 break-words">
              <span className="font-medium text-foreground">{group.game}</span>
              <span className="text-muted"> · {group.players.map((player) => player.name).join(", ")}</span>
              {viewerId && group.players.some((player) => player.id !== viewerId) && (
                <Link className="ml-2 font-medium text-accent underline" href={instantSessionPrefillHref(group.gameId, group.players.filter((player) => player.id !== viewerId).map((player) => player.id))}>
                  Jouer ensemble
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      <ButtonLink href="/ce-soir" prefetch={false} variant={availability.iAmAvailable ? "secondary" : "primary"} className="self-start">
        {availability.iAmAvailable ? "Modifier ma dispo" : "Je suis dispo"}
      </ButtonLink>
    </Block>
  );
}

export interface HomeTowerChallenge {
  title: string;
  instructions: string;
  rewardFloors: number;
  expiresAt: Date;
  statusLabel: string;
  expired: boolean;
  measureKind: string | null;
  proofCode: string | null;
  allowsPastProof: boolean;
}

export type HomeTower =
  | { state: "UNAVAILABLE" }
  | { state: "NONE" }
  | { state: "CURRENT"; challenge: HomeTowerChallenge };

/**
 * Bloc 3 : le défi Tower en cours avec la preuve attendue. Le tirage ne se fait pas ici (aucune action de
 * tirage depuis le site) : le bouton renvoie vers la page Tower.
 */
export function HomeTowerBlock({ tower }: { tower: HomeTower }) {
  if (tower.state === "UNAVAILABLE") {
    return (
      <Block id="home-tower" title="Mon défi Tower">
        <p className="text-sm text-muted">Les défis ne sont pas encore activés pour ta communauté.</p>
        <ButtonLink href="/tower" prefetch={false} variant="secondary" className="self-start">The Tower</ButtonLink>
      </Block>
    );
  }
  if (tower.state === "NONE") {
    return (
      <Block id="home-tower" title="Mon défi Tower">
        <p className="text-sm text-muted">Aucun défi en cours.</p>
        <ButtonLink href="/tower" prefetch={false} variant="primary" className="self-start">Tirer mon défi</ButtonLink>
      </Block>
    );
  }
  const c = tower.challenge;
  return (
    <Block id="home-tower" title="Mon défi Tower">
      <TowerChallengeCard
        title={c.title}
        instructions={c.instructions}
        rewardFloors={c.rewardFloors}
        expiresAt={c.expiresAt}
        statusLabel={c.statusLabel}
        expired={c.expired}
        measureKind={c.measureKind}
        proofCode={c.allowsPastProof ? null : c.proofCode}
        extra={!c.expired && <p className="min-w-0 break-words text-xs font-medium text-foreground">{towerProofRuleNotice(c.allowsPastProof)}</p>}
      />
      <ButtonLink href="/tower" prefetch={false} variant={c.expired ? "primary" : "secondary"} className="self-start">
        {c.expired ? "Tirer mon défi" : "Voir mon défi"}
      </ButtonLink>
    </Block>
  );
}

/** Petit bloc sous « Mon défi Tower » : les preuves que le lecteur peut juger. Masqué quand il n'y en a aucune. */
export function HomeTowerVotesBlock({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <Block id="home-tower-votes" title={`${count} ${plural(count, "défi attend", "défis attendent")} ton vote`}>
      <ButtonLink href="/tower?onglet=a-valider" prefetch={false} variant="secondary" className="self-start">Voir les défis à valider</ButtonLink>
    </Block>
  );
}

export const WHATS_NEW_TYPE_LABELS: Record<string, string> = {
  session: "Soirée",
  project: "Projet",
  classified: "Joueur",
  team: "Famille",
};

export interface HomeWhatsNewItem {
  type: "session" | "project" | "classified" | "team";
  id: string;
  title: string;
  subtitle: string;
  href: string;
  date: string;
}

/**
 * Bloc « Ça bouge sur The Tower » (retour Maxime du 16/12, point 3) : les nouveautés publiques
 * récentes, tous types confondus, 6 au plus. Lecture seule, aucune action, donc aucun ping Discord.
 */
export function HomeWhatsNewBlock({ items, now }: { items: HomeWhatsNewItem[]; now: string }) {
  if (!items.length) return null;
  const nowDate = new Date(now);
  // Le plus récent affiché ici marque le bloc comme vu (la liste est déjà triée, items[0] est le plus récent).
  const latestAt = items[0].date;
  return (
    <Block id="home-whats-new" title="Ça bouge sur The Tower">
      <WhatsNewSeenMarker latestAt={latestAt} />
      <ul aria-label="Nouveautés publiques" className="flex flex-col gap-2">
        {items.map((item) => {
          const itemDate = new Date(item.date);
          const isNew = isWhatsNewRecent(itemDate, nowDate);
          return (
          <li key={`${item.type}-${item.id}`} className="min-w-0">
            <Link href={item.href} prefetch={false} className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-foreground">{item.title}</span>
                <span className="block truncate text-xs text-muted">{item.subtitle}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className="flex items-center gap-1">
                  {isNew ? (
                    <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground">Nouveau</span>
                  ) : null}
                  <span className="rounded-full bg-surface-hover px-2 py-0.5 text-[11px] font-medium text-muted">
                    {WHATS_NEW_TYPE_LABELS[item.type]}
                  </span>
                </span>
                <time dateTime={item.date} className="text-[11px] text-muted">{formatWhatsNewDate(itemDate, nowDate)}</time>
              </span>
            </Link>
          </li>
          );
        })}
      </ul>
    </Block>
  );
}

/** Bloc 4 : mon niveau, en petit. */
export function HomeLevelBadge({ level }: { level: number }) {
  return (
    <Link href="/ascension" prefetch={false} className="inline-flex self-start rounded-full bg-surface-hover px-3 py-1 text-xs font-medium text-muted hover:text-foreground">
      {levelTierLabel(level)}
    </Link>
  );
}
