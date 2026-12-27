import type { Prisma } from "@prisma/client";
import { findActiveMembership } from "@/lib/community-access";
import { communityMemberUserWhere } from "@/lib/community-isolation";
import { uniqueGameOptions } from "@/lib/game-search";
import { loadGameSuggestions } from "@/lib/game-suggestions";
import { plural } from "@/lib/plural";
import { prisma } from "@/lib/prisma";
import { profileVisibilityWhere } from "@/lib/profile-visibility";
import { checkRateLimit, RATE_LIMIT_MESSAGE } from "@/lib/rate-limit";
import { getTonightBoard } from "@/lib/tonight";
import { instantSessionPrefillHref, isTonightEnabled } from "@/lib/tonight-rules";
import { toDateInputValue, wallClockNow } from "@/lib/wallclock";
import { isAssistantEnabled } from "./config";
import { answerHelp, type HelpAnswer } from "./help";
import { assistantHref } from "./links";
import { parseRequest, type AssistantGame, type AssistantMember, type ParsedRequest, type SessionDraft } from "./parse";
import { ASSISTANT_MAX_LENGTH, normalizeText } from "./text";

/**
 * Réponse de l'assistant. Lecture seule : aucune écriture, aucune notification, aucun appel externe, et la phrase n'est ni gardée ni journalisée.
 * Tout est limité au serveur reçu et à ce que la personne voit déjà : un joueur masqué est indistinct d'un joueur inconnu.
 */
export type AssistantReply =
  | { kind: "help"; topics: HelpAnswer[] }
  | { kind: "play"; text: string; games: { id: string; name: string; hint: string | null; prepareHref: string; nowHref: string }[]; ideas: string[] }
  | { kind: "session"; draft: SessionDraft; game: string | null; guests: string[] }
  | { kind: "unknown" }
  | { kind: "error"; message: string };

const GAMES_SHOWN = 6;
const NO_COMMUNITY = "Choisis d’abord un serveur dont tu es membre.";
const error = (message: string): AssistantReply => ({ kind: "error", message });

const visibleMembers = async (communityId: string): Promise<Prisma.UserWhereInput> => ({ AND: [await communityMemberUserWhere(communityId), profileVisibilityWhere()] });

/** Jeux possédés par la personne ou par un membre visible de ce serveur : jamais tout le catalogue. */
export async function listAssistantGames(userId: string, communityId: string): Promise<AssistantGame[]> {
  const games = await prisma.game.findMany({
    where: { userGames: { some: { owned: true, user: { OR: [{ id: userId }, await visibleMembers(communityId)] } } } },
    select: { id: true, name: true, igdbId: true, steamAppId: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  return uniqueGameOptions(games).map(({ id, name }) => ({ id, name }));
}

async function listMembers(userId: string, communityId: string): Promise<AssistantMember[]> {
  const users = await prisma.user.findMany({
    where: { AND: [{ id: { not: userId } }, await visibleMembers(communityId)] },
    select: { id: true, discordName: true, discordId: true },
    orderBy: [{ discordName: "asc" }, { id: "asc" }],
  });
  return users.map(({ id, discordName, discordId }) => ({ id, name: discordName, discordId }));
}

export async function askAssistant({ userId, communityId, text, now = wallClockNow() }: {
  userId: string;
  communityId: string | null;
  text: string;
  now?: Date;
}): Promise<AssistantReply> {
  if (!isAssistantEnabled()) return error("L’assistant n’est pas ouvert pour le moment.");
  if (!text.trim()) return error("Écris ta demande, par exemple « à quoi on joue ce soir ? ».");
  if (text.length > ASSISTANT_MAX_LENGTH) return error(`Ta demande est trop longue : ${ASSISTANT_MAX_LENGTH} caractères au maximum.`);
  if (!checkRateLimit(userId, "assistant", { limit: 20 })) return error(RATE_LIMIT_MESSAGE);
  const membership = communityId ? await findActiveMembership(userId, communityId) : null;
  if (!communityId || !membership) return error(NO_COMMUNITY);

  const [games, members] = await Promise.all([listAssistantGames(userId, communityId), listMembers(userId, communityId)]);
  const request = parseRequest(text, now, games, members);
  if (request.intent === "session") {
    const { draft } = request;
    return {
      kind: "session", draft,
      game: games.find(({ id }) => id === draft.gameId)?.name ?? null,
      guests: members.filter(({ id }) => draft.guestIds.includes(id)).map(({ name }) => name),
    };
  }
  if (request.intent === "play") return suggestGames({ userId, communityId, now, request, members, classifieds: membership.community.playerClassifiedsEnabled });
  const topics = answerHelp(text, membership.community);
  return topics.length ? { kind: "help", topics } : { kind: "unknown" };
}

async function suggestGames({ userId, communityId, now, request: { draft, playerCount, text, unknownNames, excludedIds, excludedGameIds }, members: everyone, classifieds }: {
  userId: string;
  communityId: string;
  now: Date;
  request: ParsedRequest;
  members: AssistantMember[];
  classifieds: boolean;
}): Promise<AssistantReply> {
  const members = everyone.filter(({ id }) => !excludedIds.includes(id));
  const idea = (names: string[]) => names.slice(0, GAMES_SHOWN).map((name) => `À quoi on joue avec ${name} ?`);
  const play = (reply: string, ideas: string[], games: Extract<AssistantReply, { kind: "play" }>["games"] = []): AssistantReply => ({ kind: "play", text: reply, games, ideas: [...new Set(ideas)] });
  const guestQuestion = draft.questions.find(({ kind }) => kind === "guest");
  if (guestQuestion) return play(guestQuestion.text.replace("Qui invites-tu ?", "Précise avec qui tu joues."), idea(guestQuestion.choices.map(({ label }) => label)));
  const missing = unknownNames.length ? `Je ne trouve pas ${unknownNames.map((name) => `« ${name.slice(0, 32)} »`).join(", ")} parmi les joueurs de ton serveur. ` : "";
  if (missing && !draft.guestIds.length) return play(missing.trim(), idea(members.map(({ name }) => name)));

  // Personnes nommées, sinon celles qui se sont dites dispos ce soir (déclarations et disponibilités), comme sur « Qui joue ce soir ? ».
  let others = members.filter(({ id }) => draft.guestIds.includes(id));
  const named = others.length > 0;
  const wanted = new Map<string, number>();
  if (!named) {
    if (!isTonightEnabled() || !classifieds) return play("Dis-moi avec qui tu joues : « à quoi on joue avec Paul et Zoé ? ».", idea(members.map(({ name }) => name)));
    const board = await getTonightBoard(userId, communityId, now);
    const available = new Set([...board.players.flatMap(({ players }) => players), ...board.planned].map(({ id }) => id));
    others = members.filter(({ id }) => available.has(id));
    for (const { game, players } of board.players) wanted.set(normalizeText(game), players.length);
    if (!others.length) return play("Personne d’autre ne s’est dit dispo ce soir. Dis-moi avec qui tu joues.", idea(members.map(({ name }) => name)));
  }
  const group = others.length + 1;
  const names = others.map(({ name }) => name);
  if (playerCount !== null && playerCount < group) {
    return play(`Vous êtes ${group} avec toi et tu cherches un jeu pour ${playerCount}. Dis-moi avec qui tu joues.`, idea(names));
  }
  const count = Math.max(playerCount ?? 0, group);
  const { suggestions: shared, error: failure } = await loadGameSuggestions(userId, [userId, ...others.map(({ id }) => id)], { memberWhere: await communityMemberUserWhere(communityId), playerCount: count });
  if (failure) return error("La liste des membres a changé. Réessaie.");
  const suggestions = shared.filter(({ id }) => !excludedGameIds.includes(id));
  const who = `${missing}${named ? "Avec" : "Dispos ce soir :"} ${names.slice(0, 8).join(", ")}${names.length > 8 ? ` et ${names.length - 8} ${plural(names.length - 8, "autre")}` : ""}`;
  if (!suggestions.length) return play(`${who}. Je ne trouve aucun jeu que vous avez tous et qui se joue à ${count}.`, group > 2 ? idea(names) : []);

  const demand = (name: string) => wanted.get(normalizeText(name)) ?? 0;
  const tonight = !named || /\bce soir\b/.test(text);
  const top = [...suggestions].sort((a, b) => demand(b.name) - demand(a.name)).slice(0, GAMES_SHOWN);
  return play(`${who}. ${plural(top.length, "Un jeu que vous avez tous", "Des jeux que vous avez tous")}, à ${count} :`, [], top.map(({ id, name, capacityKnown }) => ({
    id, name,
    hint: demand(name) ? `${demand(name)} ${plural(demand(name), "joueur le propose", "joueurs le proposent")} ce soir` : capacityKnown ? null : "Nombre de joueurs non renseigné",
    prepareHref: assistantHref({ gameId: id, date: tonight ? toDateInputValue(now) : draft.date, guestIds: others.map((other) => other.id), communityId }),
    nowHref: instantSessionPrefillHref(id, others.map((other) => other.id)),
  })));
}
