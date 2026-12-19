import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { creationMemberUserWhere } from "@/lib/community-isolation";
import { prisma } from "@/lib/prisma";
import { listActiveInstantSessions, getActiveInstantSessionForUser } from "@/lib/instant-sessions";
import { RATE_LIMIT_MESSAGE } from "@/lib/rate-limit";
import { VALIDATION_ERROR_KEY, VALIDATION_ERROR_MESSAGE } from "@/lib/validations";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Avatar } from "@/components/ui/Avatar";
import { InstantSessionCreateForm } from "@/components/jouer-maintenant/InstantSessionCreateForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { gameWarningsSelect } from "@/lib/game-warnings";
import { uniqueGameOptions } from "@/lib/game-search";
import type { NotifyRecipientCandidate } from "@/components/NotifyRecipientsField";
import { pageMetadata } from "@/lib/page-title";
import { plural } from "@/lib/plural";
import { teamRivalriesEnabled } from "@/lib/team-rivalries-rules";
import { profileVisibilityWhere } from "@/lib/profile-visibility";

export const metadata = pageMetadata("Jouer maintenant");

const ERROR_MESSAGES: Record<string, string> = {
  rate_limited: RATE_LIMIT_MESSAGE,
  [VALIDATION_ERROR_KEY]: VALIDATION_ERROR_MESSAGE,
  already_in_another_session: "Tu es déjà dans une autre soirée instantanée active — quitte-la d'abord.",
};

/**
 * V2 — "Jouer maintenant" : liste des sessions instantanées ACTIVES
 * (visibles/rejoignables par n'importe quel utilisateur authentifié,
 * voir le commentaire de modèle `InstantSession`, schema.prisma — pas de
 * confidentialité par invitation comme les soirées planifiées) + création.
 * Distinct de `/roulette` (tirage d'un jeu parmi des propositions) et de
 * `/sessions` (soirées planifiées à l'avance).
 */
export default async function JouerMaintenantPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; gameId?: string; notifyUserIds?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  const { error, gameId: requestedGameId, notifyUserIds: requestedGuestIds } = await searchParams;
  const errorMessage = error ? (ERROR_MESSAGES[error] ?? null) : null;
  const maxDurationLabel = teamRivalriesEnabled() ? "2 h maximum" : "3 h maximum";

  const memberScope = await creationMemberUserWhere(user.id);
  const [activeSessions, myActiveSession, gamesRaw, potesRaw] = await Promise.all([
    listActiveInstantSessions(user.id),
    getActiveInstantSessionForUser(user.id),
    prisma.game.findMany({
      select: { id: true, name: true, igdbId: true, steamAppId: true, ...gameWarningsSelect },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    prisma.user.findMany({
      where: { AND: [{ id: { not: user.id } }, memberScope, profileVisibilityWhere()] },
      select: { id: true, discordName: true, discordAvatar: true, color: true },
      orderBy: { discordName: "asc" },
    }),
  ]);
  const potes: NotifyRecipientCandidate[] = potesRaw.map((p) => ({ ...p, tagIds: [] }));
  // Sélecteur (recherche locale + IGDB) sans doublon visible ; les éditions
  // distinctes restent deux choix, aucune ligne n'est fusionnée en base.
  const games = uniqueGameOptions(gamesRaw);
  const selectedGame = games.find((game) => game.id === requestedGameId) ?? null;
  const requestedIds = new Set((requestedGuestIds ?? "").split(",").map((id) => id.trim()).filter(Boolean));
  const initialGuestIds = potes.filter((pote) => requestedIds.has(pote.id)).map((pote) => pote.id);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12 lg:max-w-4xl">
      <PageHeader
        eyebrow="Une partie spontanée"
        title="Jouer maintenant"
        description={`Démarre un jeu, tes potes rejoignent librement tant qu’elle est active (${maxDurationLabel}). Distinct des soirées planifiées et de la roulette.`}
      />
      <div className="flex flex-wrap gap-3">
        <Link href="/joueurs" className="text-sm font-medium text-accent">Il te manque un joueur ? Publie une annonce →</Link>
        <Link href="/equipes" className="text-sm font-medium text-accent">Créer un projet de famille durable →</Link>
      </div>

      {errorMessage && (
        <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{errorMessage}</p>
      )}

      {myActiveSession ? (
        <Card className="flex items-center justify-between gap-3">
          <p className="text-sm text-foreground">Tu es déjà dans une soirée instantanée active.</p>
          <Link href={`/jouer-maintenant/${myActiveSession.id}`} className="text-sm font-medium text-accent">
            Y retourner →
          </Link>
        </Card>
      ) : (
        <Card>
          <InstantSessionCreateForm localGames={games} potes={potes} defaultSelection="none" initialGame={selectedGame} initialGuestIds={initialGuestIds} />
        </Card>
      )}

      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-foreground">
          Soirées actives ({activeSessions.length})
        </h2>
        {activeSessions.length === 0 ? (
          <EmptyState icon="🎮" title="Aucune soirée instantanée en cours." />
        ) : (
          <ul className="flex flex-col gap-2">
            {activeSessions.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/jouer-maintenant/${s.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 transition-colors hover:bg-surface-hover"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar
                      src={s.createdBy.discordAvatar}
                      alt=""
                      size={36}
                      ringColor={s.createdBy.color}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{s.game.name}</p>
                      <p className="text-xs text-muted">
                        {s.presence.length} {plural(s.presence.length, "participant")} · par{" "}
                        {s.createdBy.discordName}
                      </p>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
