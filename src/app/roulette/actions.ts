"use server";

import { resumeCreation } from "@/lib/creation-resume";

import { createOnce, creationKey, lockCreationMembers } from "@/lib/creation-intent";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getScopedPrisma, scopedTransactionPrisma, withCommunity } from "@/lib/community-scoped-client";
import { getIsolationScope, creationMemberUserWhere, isCommunityIsolationEnabled } from "@/lib/community-isolation";
import { isSessionAnnounceViaBotEnabledFor, pickCreationCommunityId } from "@/lib/community-channels";
import { announcementRefusal, requireCommunityBotAnnouncement } from "@/lib/community-announcement-required";
import { enqueueRouletteDirectMessages } from "@/lib/roulette-dm";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import { checkRateLimit } from "@/lib/rate-limit";
import { DailyCreationLimitError, SESSION_QUOTA_ERROR_KEY } from "@/lib/creation-quota";
import {
  createRouletteSessionSchema,
  createRouletteSchema,
  submitRouletteEntriesSchema,
} from "@/lib/validations";
import { parseDateAndTime, wallClockNow } from "@/lib/wallclock";
import { awardXp } from "@/lib/xp-actions";
import { XP_AMOUNTS } from "@/lib/xp";
import { checkSessionsCreatedBadges } from "@/lib/badges";
import { announceSessionResult } from "@/lib/discord-announce";
import { isRealDiscordFailure, type PostToDiscordResult } from "@/lib/discord";
import { announceRouletteCreated } from "@/lib/discord-roulette";
import { cancelRoulette, isRouletteProposalOpen, spinRoulette } from "@/lib/roulette";
import { createRouletteResultSession } from "@/lib/sessions";
import { resolveNotifiedUserIds } from "@/lib/notify-recipients";
import { vetoRouletteGame, type RouletteVetoResult } from "@/lib/roulette-veto-db";
import { RATE_LIMIT_ERROR_KEY } from "@/lib/rate-limit";
import { getGroupLibraryGames } from "@/lib/game-library";
import { rankGameSuggestions } from "@/lib/game-preferences";
import { profileVisibilityWhere } from "@/lib/profile-visibility";

/**
 * Créer la soirée depuis le résultat de la roue (Sprint 3, /roulette).
 * Contrairement à `createSession` (statut `VOTING`, vote à ouvrir), la
 * roue a déjà décidé le jeu — la session est créée directement
 * `SCHEDULED` avec `decidedGameId` déjà posé, exactement l'état dans
 * lequel `closeSession` laisse une session normale une fois le vote
 * clôturé (même invariant, cf. `src/lib/sessions.ts`). Un `Proposal` +
 * des `Vote` sont créés pour le jeu gagnant, un par participant : ça fait
 * fonctionner SANS AUCUNE modification tout ce qui lit "les votants du
 * jeu gagnant" ailleurs dans l'app (compteur "joueurs inscrits" sur
 * `/`/`/sessions`, saisie des résultats, vote de superlatifs...).
 *
 * Annonce Discord : `announceSessionResult` (le même embed "🎮 Soirée
 * validée : [Jeu]" que la clôture normale d'un vote) plutôt que
 * `announceSessionCreated` ("📣 Nouvelle soirée" invite à voter) — un
 * jeu déjà décidé par la roue n'a rien à faire voter, "soirée validée"
 * est le message qui correspond réellement à ce qui vient de se passer.
 * UNIQUEMENT pour un tournoi/une session restée sur le webhook
 * (`announceViaBot: false`) — bug remonté en production : cette création
 * ignorait jusqu'ici TOTALEMENT `DISCORD_BOT_SESSION_ANNOUNCE_ENABLED`,
 * appelait donc TOUJOURS ce webhook même la catégorie bot activée. Corrigé
 * via `createRouletteResultSession` (src/lib/sessions.ts), chemin partagé
 * avec `spinRoulette` (mode async).
 */
export async function createSessionFromRouletteAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const resumed = await resumeCreation(user.id, "ROULETTE_SESSION", formData);
  if (resumed) redirect(resumed);
  if (!checkRateLimit(user.id, "createSessionFromRoulette")) {
    redirect("/roulette?error=rate_limited");
  }

  const input = createRouletteSessionSchema.safeParse({
    gameId: String(formData.get("gameId") ?? ""),
    date: String(formData.get("date") ?? ""),
    time: String(formData.get("time") ?? ""),
    participantIds: formData.getAll("participantId").map(String),
  });
  if (!input.success) redirect("/roulette?error=donnees_invalides");
  const { gameId, date: dateStr, time: timeStr, participantIds } = input.data;

  const game = await prisma.game.findUnique({ where: { id: gameId }, select: { id: true } });
  if (!game) redirect("/roulette?error=donnees_invalides");

  // Ne garde que des ids qui correspondent réellement à un user existant
  // (même garde défensive que `createSession`/ping sélectif) — le créateur
  // est toujours inclus même s'il a été retiré côté client par erreur.
  const validUsers = await prisma.user.findMany({
    where: { AND: [{ id: { in: participantIds } }, await creationMemberUserWhere(user.id), profileVisibilityWhere()] },
    select: { id: true },
  });
  const finalParticipantIds = [...new Set([user.id, ...validUsers.map((u) => u.id)])];
  if (finalParticipantIds.length < 2) redirect("/roulette?error=donnees_invalides");

  if (formData.get("gameMode") === "common") {
    // Revalide à la confirmation la totalité du roster et le jeu partagé :
    // les hidden fields du navigateur ne sont jamais une autorité.
    const requestedIds = [...new Set(participantIds)];
    if (requestedIds.length !== finalParticipantIds.length || !requestedIds.includes(user.id)) {
      redirect("/roulette?error=donnees_invalides");
    }
    const commonGames = await getGroupLibraryGames(user.id, requestedIds);
    const selectedGame = commonGames.find((candidate) => candidate.id === gameId);
    if (!selectedGame) redirect("/roulette?error=donnees_invalides");
    const preferences = await prisma.user.findMany({
      where: { id: { in: requestedIds }, ...(await creationMemberUserWhere(user.id)) },
      select: { id: true, preferredGameCategories: true, refusedGameCategories: true },
    });
    if (preferences.length !== requestedIds.length) redirect("/roulette?error=donnees_invalides");
    const refused = await prisma.userGameRefusal.count({ where: { gameId, userId: { in: requestedIds } } });
    const eligible = rankGameSuggestions([selectedGame], preferences).suggestions.length === 1;
    if (refused > 0 || !eligible) redirect("/roulette?error=donnees_invalides");
  }

  const date = parseDateAndTime(dateStr, timeStr);

  const outcome = await createRouletteResultSession({
    creationKey: creationKey(formData.get("creationKey"), true),
    date,
    decidedGameId: gameId,
    decidedTime: date,
    createdById: user.id,
    notifiedUserIds: finalParticipantIds,
    enforceDailyLimit: true,
  }).catch((error: unknown) => {
    if (error instanceof DailyCreationLimitError) redirect(`/roulette?error=${SESSION_QUOTA_ERROR_KEY}`);
    return announcementRefusal(error);
  });
  if ("error" in outcome) return outcome;
  const { session, announceViaBot, proposalId, replayed } = outcome;

  const xpResult = await awardXp(user.id, session.communityId,
    "CREATE_SESSION",
    session.id,
    XP_AMOUNTS.CREATE_SESSION
  );
  const badgeUnlocked = await checkSessionsCreatedBadges(user.id, session.communityId);

  // Jamais les deux transports à la fois — voir `createRouletteResultSession`
  // (l'enqueue bot a déjà réussi, atomiquement avec la création de la
  // session, si `announceViaBot` est vrai).
  let announceResult: PostToDiscordResult = { ok: true };
  if (!announceViaBot && !replayed) {
    const winner = await prisma.proposal.findUniqueOrThrow({
      where: { id: proposalId },
      include: { game: true, votes: { include: { user: true } } },
    });
    announceResult = await announceSessionResult(session, winner, false);
  }

  revalidatePath("/sessions");
  revalidatePath("/roulette");

  const params = new URLSearchParams();
  if (isRealDiscordFailure(announceResult)) params.set("discord", "echec");
  if (badgeUnlocked) params.set("celebrate", "badge");
  else if (xpResult.leveledUp) params.set("celebrate", "levelup");
  const query = params.toString();
  redirect(`/sessions/${session.id}${query ? `?${query}` : ""}`);
}

/**
 * Créer une roulette ASYNCHRONE (FIX Sprint 3) — contrairement au mode
 * instant ci-dessus, aucun jeu n'est décidé ici : juste un créneau, une
 * deadline de proposition, et la liste des potes invités
 * (`Roulette.notifiedUserIds`, même type que `Session.notifiedUserIds`).
 * Chaque invité propose ses 2 jeux séparément sur `/roulette/[id]`
 * (`submitRouletteEntriesAction`), potentiellement à des moments
 * différents — c'est tout le point du mode async.
 */
export async function createRouletteAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const resumed = await resumeCreation(user.id, "ROULETTE", formData);
  if (resumed) redirect(resumed);
  if (!checkRateLimit(user.id, "createRoulette")) {
    redirect("/roulette?tab=creer&error=rate_limited");
  }

  const input = createRouletteSchema.safeParse({
    date: String(formData.get("date") ?? ""),
    time: String(formData.get("time") ?? ""),
    deadlineOffset: String(formData.get("deadlineOffset") ?? "1"),
    participantIds: formData.getAll("participantId").map(String),
  });
  if (!input.success) redirect("/roulette?tab=creer&error=donnees_invalides");
  const { date: dateStr, time: timeStr, deadlineOffset, participantIds } = input.data;

  const scheduledAt = parseDateAndTime(dateStr, timeStr);
  const deadline = new Date(scheduledAt.getTime() - Number(deadlineOffset) * 60 * 60 * 1000);
  if (deadline <= wallClockNow()) {
    redirect("/roulette?tab=creer&error=deadline_trop_proche");
  }

  // Même garde défensive que `createSession`/ping sélectif — le créateur
  // est toujours inclus même s'il a été retiré côté client par erreur.
  const validUsers = await prisma.user.findMany({
    where: { AND: [{ id: { in: participantIds } }, await creationMemberUserWhere(user.id), profileVisibilityWhere()] },
    select: { id: true },
  });
  const finalParticipantIds = [...new Set([user.id, ...validUsers.map((u) => u.id)])];

  const communityId = await pickCreationCommunityId(user.id);
  if (isCommunityIsolationEnabled() && communityId === null) redirect("/roulette?tab=creer&error=donnees_invalides");
  // Sans salon d'annonce, le tirage ne pourrait jamais devenir une soirée : refus dès la création, avant tout envoi.
  try {
    await requireCommunityBotAnnouncement(communityId, await isSessionAnnounceViaBotEnabledFor(communityId));
  } catch (error) {
    return announcementRefusal(error);
  }
  const { result: roulette, replayed } = await createOnce(user.id, "ROULETTE", creationKey(formData.get("creationKey"), true), async (tx) => {
  await lockCreationMembers(tx, communityId, finalParticipantIds);
  const scopedDb = scopedTransactionPrisma(tx, await getIsolationScope(user.id, tx));
  const created = await scopedDb.roulette.create({
    data: {
      createdById: user.id,
      ...withCommunity(communityId),
      scheduledAt,
      deadline,
      notifiedUserIds: finalParticipantIds,
    },
  });

  await enqueueRouletteDirectMessages(created.id, "created", finalParticipantIds, tx);
  return created;
  }, (created) => created.id, async (tx, id) => {
    const scopedDb = scopedTransactionPrisma(tx, await getIsolationScope(user.id, tx));
    return scopedDb.roulette.findUniqueOrThrow({ where: { id } });
  });

  if (!replayed) await announceRouletteCreated(roulette, user);

  revalidatePath("/roulette");
  redirect(`/roulette/${roulette.id}`);
}

/**
 * Enregistre les 2 jeux proposés par l'utilisateur courant (jamais un
 * autre — pas de `userId` pris depuis `formData`). Remplace toute
 * proposition précédente (`deleteMany` puis `createMany` en transaction) :
 * un pote peut revenir changer d'avis tant que la deadline n'est pas
 * passée, `isRouletteProposalOpen` fait le même garde-fou que
 * `isVotingOpen` pour une session classique.
 */
export async function submitRouletteEntriesAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!checkRateLimit(user.id, "submitRouletteEntries")) return;

  const input = submitRouletteEntriesSchema.safeParse({
    rouletteId: String(formData.get("rouletteId") ?? ""),
    gameIds: formData.getAll("gameId").map(String),
  });
  if (!input.success) return;
  const { rouletteId, gameIds } = input.data;

  const scopedDb = await getScopedPrisma(user.id);
  const roulette = await scopedDb.roulette.findUnique({
    where: { id: rouletteId },
    select: { status: true, deadline: true, createdById: true, notifiedUserIds: true },
  });
  if (!roulette || !isRouletteProposalOpen(roulette)) return;
  // Confidentialité — seuls le créateur et les invités (`notifiedUserIds`)
  // peuvent proposer des jeux sur cette roulette, jamais un pote non
  // invité qui aurait deviné/reçu l'id.
  const invitedIds = resolveNotifiedUserIds(roulette.notifiedUserIds) ?? [];
  if (roulette.createdById !== user.id && !invitedIds.includes(user.id)) return;

  const games = await prisma.game.findMany({
    where: { id: { in: gameIds } },
    select: { id: true },
  });
  if (games.length !== 2) return;

  await prisma.$transaction([
    prisma.rouletteEntry.deleteMany({ where: { rouletteId, userId: user.id } }),
    prisma.rouletteEntry.createMany({
      data: gameIds.map((gameId) => ({ rouletteId, userId: user.id, gameId })),
    }),
  ]);

  revalidatePath(`/roulette/${rouletteId}`);
}

/**
 * Déclenchement manuel du tirage par le créateur ("à la deadline ou
 * manuellement", spec) — n'attend pas le cron. `spinRoulette` gère déjà
 * l'annulation silencieuse si moins de 2 participants ont proposé, rien
 * de spécifique à refaire ici.
 */
export async function forceSpinRouletteAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!checkRateLimit(user.id, "forceSpinRoulette")) return;

  const rouletteId = String(formData.get("rouletteId") ?? "");
  if (!rouletteId) return;

  const scopedDb = await getScopedPrisma(user.id);
  const roulette = await scopedDb.roulette.findUnique({
    where: { id: rouletteId },
    select: { createdById: true, status: true },
  });
  if (!roulette || roulette.createdById !== user.id || roulette.status !== "OPEN") return;

  const spin = await spinRoulette(rouletteId);
  if (spin?.blocked) redirect(`/roulette/${rouletteId}?error=sans_salon`);

  revalidatePath(`/roulette/${rouletteId}`);
  revalidatePath("/roulette");
}

/** Annulation par le créateur (#1113) : proposée sur la page quand le tirage est bloqué faute de salon d'annonce. */
export async function cancelRouletteAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!checkRateLimit(user.id, "forceSpinRoulette")) return;

  const rouletteId = String(formData.get("rouletteId") ?? "");
  if (!rouletteId) return;

  const scopedDb = await getScopedPrisma(user.id);
  const roulette = await scopedDb.roulette.findUnique({ where: { id: rouletteId }, select: { createdById: true } });
  if (!roulette || roulette.createdById !== user.id) return;

  await cancelRoulette(rouletteId);

  revalidatePath(`/roulette/${rouletteId}`);
  revalidatePath("/roulette");
}

/** Veto du jeu tiré d'une roulette asynchrone (VOTE_VETO_ENABLED) : relance sans les jeux vetoés, annonce éditée. */
export async function vetoRouletteAction(formData: FormData): Promise<RouletteVetoResult | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!checkRateLimit(user.id, "vetoRoulette")) return { ok: false, error: RATE_LIMIT_ERROR_KEY };
  const rouletteId = String(formData.get("rouletteId") ?? "");
  if (!rouletteId) return { ok: false, error: "forbidden" };
  const result = await vetoRouletteGame({ rouletteId, userId: user.id });
  if (result.ok) {
    revalidatePath(`/roulette/${rouletteId}`);
    revalidatePath("/sessions");
  }
  return result;
}
