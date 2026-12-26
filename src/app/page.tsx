import { withCommunityReadContext } from "@/lib/community-read-context";
import { signIn } from "@/auth";
import { authErrorView } from "@/lib/auth-error-messages";
import { getCurrentUser } from "@/lib/current-user";
import { requireCommunityChosen, safeProtectedReturnPath } from "@/lib/community-picker";
import { prisma } from "@/lib/prisma";
import { getActiveScopedPrisma } from "@/lib/community-scoped-client";
import { resolveActiveCommunityId } from "@/lib/community-isolation";
import { closeSessionIfDue } from "@/lib/sessions";
import { nowMs, todayDateOnly, wallClockNow } from "@/lib/wallclock";
import { getWeekAvailability } from "@/lib/home";
import { levelForXp } from "@/lib/xp";
import { accessibleSessionWhereFor } from "@/lib/session-access";
import { getPlayerClassifiedCommunityId } from "@/lib/player-classifieds";
import { getTonightBoard } from "@/lib/tonight";
import { isTonightEnabled, tonightSessionWindow } from "@/lib/tonight-rules";
import { getTowerChallengeState } from "@/lib/tower-challenges";
import { logger } from "@/lib/logger";
import { countTowerVotesWaiting } from "@/lib/tower-proof-review";
import { isChallengeExpired } from "@/lib/tower-challenge-expiry";
import { listWhatsNew } from "@/lib/home-whats-new";
import { Button } from "@/components/ui/Button";
import { DiscordMark, LoginLanding } from "@/components/app/LoginLanding";
import {
  HomeAvailabilityBlock,
  HomeLevelBadge,
  HomeTonightBlock,
  HomeUpcomingSessionBlock,
  HomeTowerBlock,
  HomeTowerVotesBlock,
  HomeWhatsNewBlock,
  type HomeAvailability,
  type HomeNextSession,
  type HomeTower,
} from "@/components/app/HomeBlocks";
import { getBoosterScreen } from "@/app/cartes/reads";
import { HomeV5 } from "@/components/app/HomeV5";
import { loadHomeSessionDetails, loadOwnIdentity, loadTonightPeople } from "@/lib/home-v5";
import { V6Home } from "@/components/v6/V6Home";
import { loadHomeFriends, loadHomeMissions, loadHomeNews, loadHomeSession } from "@/lib/home-v6";
import { isNewDesignEnabled } from "@/lib/appearance";
import { isV6Enabled } from "@/lib/v6";
import { isAssistantEnabled } from "@/lib/assistant/config";
import { PullToRefresh } from "@/components/PullToRefresh";

// Fix bug remonté (certains utilisateurs ne peuvent pas se connecter,
// erreur "pkceCodeVerifier value could not be parsed" côté serveur) —
// Auth.js masque volontairement la vraie cause derrière `error=Configuration`
// pour tout `InvalidCheck`/`CallbackRouteError` (voir `auth.ts`, callback
// `logger.error`, qui logue la vraie cause côté serveur). `trustHost`
// est déjà activé et `AUTH_URL` déjà documentée comme requise (voir
// docs/archive/README_IMPLEMENTATION_HISTORY_2026-10.md) — les deux pistes de fix habituelles pour ce type d'erreur.
// La cause la plus probable restante pour un sous-ensemble d'utilisateurs
// seulement : le cookie PKCE ne survit pas à l'aller-retour vers Discord
// dans le navigateur intégré de l'appli Discord (ou d'une appli tierce),
// notoirement agressif sur la suppression de cookies entre deux domaines
// — un vrai navigateur (Safari/Chrome) n'a pas ce problème. Message
// explicite plutôt que générique, pour donner une action concrète aux
// utilisateurs concernés sans qu'ils aient besoin de nous contacter.
// Les messages sont dans src/lib/auth-error-messages.ts (testés).

// Fix UX (PR 9/9) : ne matche que la forme exacte `/potes/<id>` — jamais
// une URL absolue ni un autre chemin — pour que `redirectTo` ne puisse
// jamais devenir un open redirect, même avant la vérification en base.
const POTE_REDIRECT_PATTERN = /^\/potes\/([a-zA-Z0-9]+)$/;

export default function Home(props: { searchParams: Promise<{ error?: string; redirect?: string; compte?: string }> }) {
  return withCommunityReadContext(() => HomeContent(props));
}

async function HomeContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; redirect?: string; compte?: string }>;
}) {
  // Feature "forcer la reconnexion globale" (PR 75) — un ancien code
  // utilisait `auth()` directement ici pour décider d'afficher la page de
  // connexion (`session?.user` reste vrai pour un JWT posé avant un
  // `forceReloginAt`, Auth.js ne sait rien de ce marqueur, purement
  // applicatif). `getCurrentUser()` est la seule source de vérité qui en
  // tient compte (renvoie `null` dans ce cas) — sans ce changement, la
  // page serait tombée dans la branche "connecté" plus bas puis aurait
  // rendu une page blanche au lieu du bouton de connexion, l'inverse du
  // but de la feature.
  const user = await getCurrentUser({ allowCommunitySelection: true });
  const { error, redirect: redirectParam, compte } = await searchParams;
  const errorView = error ? authErrorView(error) : null;

  if (!user) {
    let redirectTarget: { path: string; message: string } | null = null;
    const match = redirectParam ? POTE_REDIRECT_PATTERN.exec(redirectParam) : null;
    if (match) {
      const targetUser = await prisma.user.findUnique({
        where: { id: match[1] },
        select: { discordName: true },
      });
      if (targetUser) redirectTarget = { path: redirectParam!, message: `Tu verras le profil de ${targetUser.discordName} après connexion.` };
    }
    const protectedReturnPath = safeProtectedReturnPath(redirectParam);
    if (!redirectTarget && protectedReturnPath) {
      redirectTarget = { path: protectedReturnPath, message: "Tu reviendras à cette fiche après connexion." };
    }

    return (
      <LoginLanding>

          {compte === "supprime" && (
            <p role="status" className="w-full rounded-lg bg-accent/10 p-3 text-sm text-accent">
              Ton compte a été supprimé. Merci d’avoir joué avec nous.
            </p>
          )}

          {errorView && (
            <p role="alert" className="w-full rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              {errorView.message}
              {errorView.inviteUrl && (
                <>
                  {" "}
                  <a href={errorView.inviteUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                    Rejoindre le serveur Discord The Tower
                  </a>
                </>
              )}
            </p>
          )}


          {redirectTarget && (
            <p className="w-full rounded-lg bg-accent/10 p-3 text-sm text-accent">
              {redirectTarget.message}
            </p>
          )}

          <form
            action={async () => {
              "use server";
              await signIn(
                "discord",
                redirectTarget ? { redirectTo: redirectTarget.path } : undefined
              );
            }}
            className="w-full"
          >
            <Button
              type="submit"
              variant="primary"
              className="w-full gap-2.5"
            >
              <DiscordMark />
              Se connecter avec Discord
            </Button>
          </form>
      </LoginLanding>
    );
  }

  await requireCommunityChosen(user.id, "/");
  const scopedDb = await getActiveScopedPrisma(user.id);

  // Blocs : ce soir, prochaine soirée, qui est dispo, mon défi Tower, mon niveau. Toutes les lectures partent
  // ensemble ; une soirée au vote échu est clôturée AVANT l'affichage (elle ne doit jamais apparaître
  // dans l'état d'avant), donc la lecture de la soirée est refaite si une clôture a eu lieu.
  const loadNextSession = () => {
    const { from, to } = tonightSessionWindow(wallClockNow());
    return accessibleSessionWhereFor(user.id).then((accessibleWhere) =>
      // Confidentialité des soirées : jamais une soirée privée dont l'utilisateur n'est ni créateur ni invité.
      prisma.session.findFirst({
        where: { status: { in: ["VOTING", "SCHEDULED"] }, date: { gte: from, lte: to }, ...accessibleWhere },
        orderBy: { date: "asc" },
        select: {
          id: true,
          date: true,
          status: true,
          decidedGame: { select: { name: true } },
          _count: { select: { proposals: true } },
        },
      })
    );
  };
  const loadAvailability = async (): Promise<HomeAvailability> => {
    const tonightCommunityId = isTonightEnabled() ? await getPlayerClassifiedCommunityId(user.id) : null;
    if (tonightCommunityId) {
      const board = await getTonightBoard(user.id, tonightCommunityId, wallClockNow());
      return {
        mode: "tonight",
        planned: board.planned,
        plannedStarts: board.plannedStarts,
        players: board.players.map((group) => ({ game: group.game, gameId: group.gameId, players: group.players.map((p) => ({ id: p.id, name: p.discordName })) })),
        iAmAvailable: board.myGames.length > 0,
      };
    }
    const today = todayDateOnly().toISOString();
    const day = (await getWeekAvailability(user.id)).find((d) => d.date.toISOString() === today);
    return { mode: "week", availableCount: day?.availableCount ?? 0, totalUsers: day?.totalUsers ?? 0 };
  };
  const loadTower = async (): Promise<HomeTower> => {
    const communityId = await resolveActiveCommunityId(user.id);
    if (!communityId) return { state: "UNAVAILABLE" };
    const state = await getTowerChallengeState({ communityId, userId: user.id });
    if (state.status !== "STATE") return { state: "UNAVAILABLE" };
    const current = state.attempts.find((a) => a.status === "ASSIGNED" || a.status === "SUBMITTED");
    if (!current) return { state: "NONE" };
    const expired = isChallengeExpired(current, new Date(nowMs()));
    return {
      state: "CURRENT",
      challenge: {
        title: current.title,
        instructions: current.instructions,
        rewardFloors: current.rewardFloors,
        expiresAt: current.expiresAt,
        statusLabel: expired ? "Expiré" : current.status === "SUBMITTED" ? "En vote" : "À réaliser",
        expired,
        measureKind: current.measureKind ?? null,
        proofCode: current.proofCode ?? null,
        allowsPastProof: Boolean(current.allowsPastProof),
      },
    };
  };

  // Petit bloc « N défis attendent ton vote » (masqué à 0) : une lecture de plus, jamais bloquante pour l'accueil.
  const loadVotesWaiting = async () => {
    const communityId = await resolveActiveCommunityId(user.id);
    if (!communityId) return 0;
    return countTowerVotesWaiting({ communityId, userId: user.id }).catch((error: unknown) => {
      logger.warn("home", "Compte des votes Tower indisponible.", { errorType: error instanceof Error ? error.name : "unknown" });
      return 0;
    });
  };

  const [dueSession, firstSession, upcomingSession, availability, tower, whatsNew, votesWaiting] = await Promise.all([
    accessibleSessionWhereFor(user.id).then((accessibleWhere) =>
      scopedDb.session.findFirst({
        where: { status: "VOTING", date: { lte: wallClockNow() }, ...accessibleWhere },
        select: { id: true },
        orderBy: { date: "asc" },
      })
    ),
    loadNextSession(),
    (async () => {
      const { to } = tonightSessionWindow(wallClockNow());
      const accessibleWhere = await accessibleSessionWhereFor(user.id);
      return scopedDb.session.findFirst({
        where: { status: { in: ["VOTING", "SCHEDULED"] }, date: { gt: to }, ...accessibleWhere },
        orderBy: { date: "asc" },
        select: {
          id: true,
          date: true,
          status: true,
          decidedGame: { select: { name: true } },
          _count: { select: { proposals: true } },
        },
      });
    })(),
    loadAvailability(),
    loadTower(),
    listWhatsNew(user.id, wallClockNow()),
    loadVotesWaiting(),
  ]);
  if (dueSession) await closeSessionIfDue(dueSession.id);
  const nextSession = dueSession ? await loadNextSession() : firstSession;

  if (isV6Enabled()) {
    const [session, friends, identity, booster, missions, news] = await Promise.all([
      loadHomeSession(user.id, (nextSession ?? upcomingSession)?.id ?? null, Boolean(nextSession)),
      loadHomeFriends(user.id, availability),
      loadOwnIdentity(user),
      getBoosterScreen(),
      loadHomeMissions(user.id),
      loadHomeNews(whatsNew),
    ]);
    const tonight = availability.mode === "tonight";
    return (
      <PullToRefresh>
        <V6Home
          assistant={isAssistantEnabled()}
          viewerId={user.id}
          identity={identity}
          session={session}
          availability={{
            count: friends?.length ?? (tonight ? 0 : availability.availableCount),
            totalUsers: tonight ? 0 : availability.totalUsers,
            friends,
            games: tonight ? availability.players : [],
            iAmAvailable: tonight && availability.iAmAvailable,
          }}
          boosters={booster.state === "ok" ? { count: booster.boosters, cardsPerBooster: booster.cardsPerBooster, cardsAvailable: booster.cardsAvailable } : null}
          missions={missions}
          news={news}
          newsLatestAt={whatsNew[0]?.date.toISOString() ?? null}
        >
          <HomeTowerBlock tower={tower} />
          <HomeTowerVotesBlock count={votesWaiting} />
        </V6Home>
      </PullToRefresh>
    );
  }

  if (isNewDesignEnabled()) {
    const toHomeSession = (session: typeof nextSession): HomeNextSession | null => session && {
      id: session.id,
      date: session.date,
      status: session.status as "VOTING" | "SCHEDULED",
      gameName: session.decidedGame?.name ?? null,
      proposalCount: session._count.proposals,
    };
    const [details, people, identity, booster] = await Promise.all([
      loadHomeSessionDetails(user.id, (nextSession ?? upcomingSession)?.id ?? null),
      loadTonightPeople(user.id, availability),
      loadOwnIdentity(user),
      getBoosterScreen(),
    ]);
    return (
      <PullToRefresh>
        <HomeV5
          viewerId={user.id}
          tonight={toHomeSession(nextSession)}
          upcoming={toHomeSession(upcomingSession)}
          details={details}
          availability={availability}
          people={people}
          identity={identity}
          boosters={booster.state === "ok" ? booster.boosters : null}
          cardsAvailable={booster.state === "ok" && booster.cardsAvailable}
        >
          <HomeTowerBlock tower={tower} />
          <HomeTowerVotesBlock count={votesWaiting} />
          <HomeWhatsNewBlock items={whatsNew.map((item) => ({ ...item, date: item.date.toISOString() }))} now={new Date().toISOString()} />
        </HomeV5>
      </PullToRefresh>
    );
  }

  const level = levelForXp(user.xpLifetime);

  return (
    <PullToRefresh>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-8 sm:px-6 sm:py-10">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="min-w-0 truncate text-xl font-semibold text-foreground sm:text-2xl">Salut, {user.discordName}</h1>
          <HomeLevelBadge level={level} />
        </header>
        <HomeWhatsNewBlock
          items={whatsNew.map((item) => ({ ...item, date: item.date.toISOString() }))}
          now={new Date().toISOString()}
        />
        <HomeTonightBlock
          next={
            nextSession
              ? {
                  id: nextSession.id,
                  date: nextSession.date,
                  status: nextSession.status as "VOTING" | "SCHEDULED",
                  gameName: nextSession.decidedGame?.name ?? null,
                  proposalCount: nextSession._count.proposals,
                }
              : null
          }
        />
        <HomeUpcomingSessionBlock
          next={upcomingSession ? {
            id: upcomingSession.id,
            date: upcomingSession.date,
            status: upcomingSession.status as "VOTING" | "SCHEDULED",
            gameName: upcomingSession.decidedGame?.name ?? null,
            proposalCount: upcomingSession._count.proposals,
          } : null}
        />
        <HomeAvailabilityBlock availability={availability} viewerId={user.id} />
        <HomeTowerBlock tower={tower} />
        <HomeTowerVotesBlock count={votesWaiting} />
      </div>
    </PullToRefresh>
  );
}
