
import { CreationForm } from "@/components/CreationForm";
import { GameWarnings } from "@/components/GameWarnings";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { requireCommunityChosen } from "@/lib/community-picker";
import { prisma } from "@/lib/prisma";
import { getActiveScopedPrisma } from "@/lib/community-scoped-client";
import { closeSessionIfDue, isSessionVisibleInHistory } from "@/lib/sessions";
import { accessibleSessionWhereFor } from "@/lib/session-access";
import { creationMemberUserWhere } from "@/lib/community-isolation";
import {
  finalizeSuperlativeVotingIfDue,
  getPendingSuperlativeVoteSessionIds,
} from "@/lib/superlative-voting";
import {
  todayDateOnly,
  toDateInputValue,
  wallClockNow,
} from "@/lib/wallclock";
import { createSession } from "./actions/session-lifecycle";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button, ButtonLink } from "@/components/ui/Button";
import { projectOrganizerEnabled } from "@/lib/projects-rules";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { EmptyState } from "@/components/ui/EmptyState";
import { PullToRefresh } from "@/components/PullToRefresh";
import { Stagger, StaggerItem } from "@/components/motion";
import { ReminderTimingsField } from "@/components/ReminderTimingsField";
import { SessionPlanningFields } from "@/components/sessions/SessionPlanningFields";
import { SessionRow } from "@/components/sessions/SessionRow";
import { DiscoverableSessions } from "@/components/sessions/DiscoverableSessions";
import { listDiscoverableSessions } from "@/lib/session-applications";
import { sessionVisibilityEnabled } from "@/lib/session-visibility";
import { RATE_LIMIT_MESSAGE } from "@/lib/rate-limit";
import { SESSION_QUOTA_ERROR_KEY, SESSION_QUOTA_MESSAGE } from "@/lib/creation-quota";
import { tagColor } from "@/lib/tags";
import { VALIDATION_ERROR_KEY, VALIDATION_ERROR_MESSAGE } from "@/lib/validations";
import { pageMetadata } from "@/lib/page-title";
import { MAX_MESSAGE_TEXT_LENGTH } from "@/lib/message-templates";
import { isAdminUser, parseAdminDiscordIds } from "@/lib/admin-rules";
import { getCommunityTeamsCommunityId, listMemberCommunityTeamOptions } from "@/lib/community-teams";
import { pickCreationCommunityId } from "@/lib/community-channels";
import { getDefaultCommunityId } from "@/lib/default-community";
import { isVoicePresenceEnabled } from "@/lib/session-voice-config";

export const metadata = pageMetadata("Soirées");

const CREATE_ERROR_MESSAGES: Record<string, string> = {
  deadline_apres_session:
    "La fin des votes doit être strictement avant l'heure de la soirée. Choisis une fin des votes plus tôt.",
  session_trop_proche:
    "Cette soirée est trop proche (ou déjà passée) pour laisser un minimum de temps de vote (30 min). Choisis une heure un peu plus tardive.",
  rate_limited: RATE_LIMIT_MESSAGE,
  [SESSION_QUOTA_ERROR_KEY]: SESSION_QUOTA_MESSAGE,
  [VALIDATION_ERROR_KEY]: VALIDATION_ERROR_MESSAGE,
};

export default async function SessionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    gameId?: string;
    date?: string;
    time?: string;
    tab?: string;
    cancelled?: string;
  }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  await requireCommunityChosen(user.id, "/sessions");
  const isVoicePresenceAdmin = isVoicePresenceEnabled() && (isAdminUser(user, parseAdminDiscordIds(process.env.ADMIN_DISCORD_IDS)) || !!await prisma.membership.findFirst({
    where: { userId: user.id, status: "ACTIVE", role: { in: ["ADMIN", "OWNER"] }, community: { status: "ACTIVE" } },
    select: { communityId: true },
  }));

  const [teamsCommunityId, routedSessionCommunityId] = await Promise.all([
    getCommunityTeamsCommunityId(user.id),
    pickCreationCommunityId(user.id),
  ]);
  const sessionCommunityId = routedSessionCommunityId ?? await getDefaultCommunityId();
  const teamOptions = teamsCommunityId === sessionCommunityId
    ? await listMemberCommunityTeamOptions(user.id, sessionCommunityId)
    : [];

  const {
    error,
    gameId,
    date: prefillDate,
    time: prefillTime,
    tab,
    cancelled,
  } = await searchParams;
  const errorMessage = error ? CREATE_ERROR_MESSAGES[error] : null;
  const activeTab: "upcoming" | "history" = tab === "history" ? "history" : "upcoming";
  const showCancelled = cancelled === "1";
  const preselectedGame = gameId
    ? await prisma.game.findUnique({ where: { id: gameId } })
    : null;

  const [potesRaw, tags] = await Promise.all([
    prisma.user.findMany({
      // Multi-communautés (PR4) : potes proposables = membres de la
      // communauté active du créateur (aucun filtre si l'isolation est éteinte).
      where: { AND: [{ id: { not: user.id } }, await creationMemberUserWhere(user.id)] },
      select: {
        id: true,
        discordName: true,
        discordAvatar: true,
        color: true,
        userTags: { select: { tagId: true } },
      },
      orderBy: { discordName: "asc" },
    }),
    prisma.tag.findMany({ orderBy: { name: "asc" } }),
  ]);
  // Sprint 3 (FEATURE 6) — sélection groupée par tag dans `NotifyRecipientsField`.
  const potes = potesRaw.map((p) => ({ ...p, tagIds: p.userTags.map((t) => t.tagId) }));
  const tagOptions = tags.map((t) => ({ id: t.id, name: t.name, color: tagColor(t.name) }));
  // Personne n'est prévenu par défaut (MP seulement pour ce qui vise personnellement le joueur),
  // quel que soit l'utilisateur connecté : aucune case n'est pré-cochée, même quand Potes = amis est allumé (A13).

  const scopedDb = await getActiveScopedPrisma(user.id);
  const dueSessions = await scopedDb.session.findMany({
    where: { status: "VOTING", date: { lte: wallClockNow() } },
    select: { id: true },
  });
  await Promise.all(dueSessions.map((s) => closeSessionIfDue(s.id)));

  const dueSuperlativeVotings = await scopedDb.session.findMany({
    where: { status: "DONE", superlativeVotingClosed: false },
    select: { id: true },
  });
  await Promise.all(
    dueSuperlativeVotings.map((s) => finalizeSuperlativeVotingIfDue(s.id))
  );

  // Confidentialité des soirées — seules les soirées créées par l'utilisateur
  // ou auxquelles il est activement invité apparaissent ici (voir
  // src/lib/session-access.ts, source de vérité unique du contrôle d'accès).
  const sessions = await scopedDb.session.findMany({
    where: await accessibleSessionWhereFor(user.id),
    include: {
      decidedGame: true,
      communityTeam: { select: { name: true } },
      _count: { select: { proposals: true } },
      proposals: {
        select: {
          gameId: true,
          votes: {
            select: {
              userId: true,
              user: { select: { discordName: true, discordAvatar: true, color: true } },
            },
          },
        },
      },
    },
    orderBy: { date: "desc" },
  });

  // "À venir" : les plus proches en premier (le tri global desc ci-dessus
  // convient à l'historique mais pas ici — on veut voir ce qui arrive,
  // pas ce qui arrive le plus tard).
  const upcoming = sessions
    .filter((s) => s.status === "VOTING" || s.status === "SCHEDULED")
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  // Cycle de vie de l'historique (V2, bug remonté en test réel) — une
  // soirée terminée/annulée depuis plus de 7 jours sort de CETTE LISTE
  // (jamais de la base ni de l'accès direct par id, voir
  // `isSessionVisibleInHistory`, sessions.ts). `pastAll` sert aussi à
  // `getPendingSuperlativeVoteSessionIds` ci-dessous : les votes de
  // récompenses restent calculés sur TOUTES les soirées `DONE` visibles
  // ici (une soirée qui sort de l'historique n'a plus de fenêtre de vote
  // ouverte de toute façon, `superlativeVotingDeadline` étant posée à
  // +24h de la clôture — bien avant tout retrait à 7 jours).
  const pastAll = sessions.filter(
    (s) => (s.status === "DONE" || s.status === "CANCELLED") && isSessionVisibleInHistory(s)
  );
  const pastDisplayed = showCancelled ? pastAll : pastAll.filter((s) => s.status !== "CANCELLED");

  const pendingSuperlativeVotes = await getPendingSuperlativeVoteSessionIds(
    user.id,
    pastAll.filter((s) => s.status === "DONE").map((s) => s.id)
  );

  // Soirées ouvertes (SESSION_VISIBILITY_ENABLED) : liste distincte, jamais mêlée à la précédente.
  const visibilityEnabled = sessionVisibilityEnabled();
  const discoverable = visibilityEnabled ? await listDiscoverableSessions(user.id) : [];

  return (
    <PullToRefresh>
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12 lg:max-w-6xl">
      <PageHeader
        eyebrow="Organise ta prochaine soirée"
        title="Soirées"
        description="Crée une soirée, invite tes potes et choisissez ensemble à quoi jouer."
        actions={<>
          <ButtonLink href="/sessions/sondages" variant="secondary" size="sm">
            Préparer une soirée
          </ButtonLink>
          {isVoicePresenceAdmin && (
            <ButtonLink href="/admin/voice-presence" variant="secondary" size="sm">
              Durées vocales
            </ButtonLink>
          )}
          {/* Roue du gambling (Sprint 3) — accès depuis /sessions, cf. spec. */}
          <ButtonLink href="/roulette" variant="secondary" size="sm">
            🎰 Roulette
          </ButtonLink>
          {/* Tournois bracket (Sprint 5) — même logique de découvrabilité. */}
          <ButtonLink href="/tournois" variant="secondary" size="sm">
            🏆 Tournois
          </ButtonLink>
          {/* V2 — "Jouer maintenant", même logique de découvrabilité —
              distinct d'une soirée planifiée ET de la roulette. */}
          <ButtonLink href="/jouer-maintenant" variant="secondary" size="sm">
            🎮 Jouer maintenant
          </ButtonLink>
          {/* Projets à organisateur (PROJECT_ORGANIZER_ENABLED) : page livrée sans aucun lien d’accès avant l’audit du 23/11. */}
          {projectOrganizerEnabled() && (
            <ButtonLink href="/projets" variant="secondary" size="sm">
              📁 Projets
            </ButtonLink>
          )}
        </>}
      />

      {errorMessage && (
        <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {errorMessage}
        </p>
      )}

      {/* Formulaire à gauche, liste à droite sur desktop — plus de scroll
          interminable pour retrouver le formulaire après avoir consulté
          la liste. */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[380px_1fr] lg:items-start">
        <Card>
          <CreationForm action={createSession} className="flex flex-col gap-3">
            <h2 id="nouvelle-soiree" className="scroll-mt-24 font-semibold text-foreground">Nouvelle soirée</h2>

            <label className="flex flex-col gap-1 text-xs text-muted">
              Nom (facultatif)
              <input name="name" type="text" maxLength={80} placeholder="Ex. : Soirée coop du vendredi" autoComplete="off" className="rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background" />
            </label>

            {teamOptions.length > 0 && <label className="flex flex-col gap-1 text-xs text-muted">
              Associer à une famille (facultatif)
              <select name="communityTeamId" defaultValue="" className="rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground">
                <option value="">Aucune famille</option>
                {teamOptions.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
              </select>
              <span>La soirée reste privée selon ses invitations habituelles.</span>
            </label>}

            {visibilityEnabled && (
              <label className="flex flex-col gap-1 text-xs text-muted">
                Visibilité
                <select name="visibility" defaultValue="PRIVATE" className="rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground">
                  <option value="PRIVATE">Privée — sur invitation uniquement</option>
                  <option value="PUBLIC">Publique — tout membre peut rejoindre</option>
                  <option value="APPLICATION">Sur candidature — tu valides les demandes</option>
                </select>
                <span>
                  Une soirée privée reste invisible à toute personne non invitée. Une soirée
                  publique est annoncée dans #🎮・soirées dès sa création, même avant le choix du
                  jeu : la carte indique « vote en cours », puis le jeu retenu y apparaît une
                  fois le vote terminé. Pour une soirée sur candidature, le nombre de places se
                  règle sur la page de la soirée, dans le bloc « Places et liste d’attente »,
                  une fois le jeu retenu : au-delà, les participants passent en liste d’attente.
                </span>
              </label>
            )}

            {preselectedGame && (
              <div className="flex flex-col gap-2 rounded-lg bg-accent/10 p-3 text-sm text-accent">
                <input type="hidden" name="gameId" value={preselectedGame.id} />
                <p>🎮 Cette soirée proposera automatiquement <strong>{preselectedGame.name}</strong></p>
                <GameWarnings game={preselectedGame} />
              </div>
            )}

            <SessionPlanningFields potes={potes} tags={tagOptions} minDate={toDateInputValue(todayDateOnly())} initialDate={prefillDate} initialTime={prefillTime} />

            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted" htmlFor="deadline-offset">
                Fin des votes
              </label>
              <select
                id="deadline-offset"
                name="deadlineOffset"
                defaultValue="6"
                className="rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <option value="0.5">30 min avant la soirée</option>
                <option value="1">1h avant la soirée</option>
                <option value="2">2h avant la soirée</option>
                <option value="6">6h avant la soirée</option>
                <option value="12">12h avant la soirée</option>
                <option value="24">24h avant la soirée</option>
                <option value="48">48h avant la soirée</option>
              </select>
              <p className="text-xs text-muted">
                Si la soirée est trop proche pour ce délai, la fin des votes est automatiquement placée 30 min avant la soirée (jamais dans le passé).
              </p>
            </div>

            <details className="text-sm text-muted">
              <summary className="cursor-pointer py-1 select-none">
                Choisir une date/heure précise à la place
              </summary>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-muted" htmlFor="deadline-date">
                    Date limite
                  </label>
                  <input
                    id="deadline-date"
                    type="date"
                    name="deadlineDate"
                    className="rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-muted" htmlFor="deadline-time">
                    Heure limite
                  </label>
                  <input
                    id="deadline-time"
                    type="time"
                    name="deadlineTime"
                    className="rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  />
                </div>
              </div>
            </details>

            <ReminderTimingsField />

            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted" htmlFor="custom-reminder">
                Message de rappel personnalisé (optionnel)
              </label>
              <textarea
                id="custom-reminder"
                name="customReminderMessage"
                rows={2}
                maxLength={MAX_MESSAGE_TEXT_LENGTH}
                placeholder="Ex. : Yo, ce soir on joue à Valheim à 21 h, tu viens ?"
                aria-describedby="custom-reminder-help"
                className="rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground placeholder:text-faint focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              />
              <p id="custom-reminder-help" className="text-xs text-muted">
                Ce message remplace le texte habituel du rappel. Exemple : « Yo, ce soir on joue à Valheim à 21 h, tu viens ? »
              </p>
            </div>

            <Button type="submit" variant="primary" fullWidthOnMobile>
              Créer la soirée
            </Button>
          </CreationForm>
        </Card>

        <div className="flex flex-col gap-4">
          <SegmentedControl
            groupId="sessions-tabs"
            activeKey={activeTab}
            options={[
              { key: "upcoming", label: "À venir", href: "/sessions?tab=upcoming" },
              { key: "history", label: "Historique", href: "/sessions?tab=history" },
            ]}
          />

          {activeTab === "upcoming" && <DiscoverableSessions sessions={discoverable} />}

          {activeTab === "upcoming" ? (
            <section className="flex flex-col gap-3">
              {upcoming.length === 0 && (
                <EmptyState icon="🎮" title="Pas encore de soirée — crée la première 🎮" />
              )}
              <Stagger className="flex flex-col gap-3">
                {upcoming.map((session) => (
                  <StaggerItem key={session.id}>
                    <SessionRow session={session} needsSuperlativeVote={false} />
                  </StaggerItem>
                ))}
              </Stagger>
            </section>
          ) : (
            <section className="flex flex-col gap-3">
              <Link
                href={`/sessions?tab=history${showCancelled ? "" : "&cancelled=1"}`}
                className="flex w-fit items-center gap-2 text-sm text-muted hover:text-foreground"
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                    showCancelled ? "border-accent bg-accent" : "border-border"
                  }`}
                >
                  {showCancelled && (
                    <span className="text-[10px] leading-none text-accent-foreground">✓</span>
                  )}
                </span>
                Afficher les annulées
              </Link>
              {pastDisplayed.length === 0 && (
                <EmptyState icon="📜" title="Aucune soirée dans l'historique." />
              )}
              <Stagger className="flex flex-col gap-3">
                {pastDisplayed.map((session) => (
                  <StaggerItem key={session.id}>
                    <SessionRow
                      session={session}
                      needsSuperlativeVote={pendingSuperlativeVotes.has(session.id)}
                    />
                  </StaggerItem>
                ))}
              </Stagger>
            </section>
          )}
        </div>
      </div>
    </div>
    </PullToRefresh>
  );
}
