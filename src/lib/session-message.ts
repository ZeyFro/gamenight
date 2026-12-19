import type { MessageCategory } from "@prisma/client";
import { pickMessageTemplate, substituteVariables } from "@/lib/message-templates";
import { formatDateFr, toTimeInputValue, wallClockNow } from "@/lib/wallclock";

export type ReminderGameProposal = {
  gameId: string;
  game: { name: string };
  votes: readonly unknown[];
};

/**
 * Jeu en tête du vote d'une soirée encore ouverte, avec son nombre de voix —
 * `null` si aucune proposition ou si aucun vote n'a encore été déposé
 * (égalité à 0 comprise, cas qui garde le texte générique). En cas
 * d'égalité entre plusieurs jeux à voix égales, choisit le PREMIER proposé
 * (`session.proposals` est déjà trié par `createdAt` croissant, voir
 * `loadSession`) — règle simple et déterministe, partagée par l'embed
 * « Soirée » et le libellé des rappels pour qu'ils nomment toujours le même jeu.
 */
export function resolveLeadingProposal<G extends { name: string }>(
  proposals: readonly { game: G; votes: readonly unknown[] }[]
): { game: G; votes: number } | null {
  if (proposals.length === 0) return null;
  let leader: { game: G; votes: number } | null = null;
  for (const proposal of proposals) {
    const votes = proposal.votes.length;
    if (votes > 0 && (!leader || votes > leader.votes)) {
      leader = { game: proposal.game, votes };
    }
  }
  return leader;
}

/**
 * Nom du jeu affiché dans un rappel Discord : le jeu décidé s'il existe,
 * sinon le jeu en tête du vote encore ouvert avec son nombre de voix
 * (ex. « Valheim, 2 voix »), même règle de départage que l'embed « Soirée »
 * (`resolveLeadingProposal`). `undefined` quand aucun vote n'existe encore :
 * `sessionMessage` garde alors « le jeu à choisir ».
 */
export function reminderGameLabel(session: {
  decidedGameId: string | null;
  proposals: readonly ReminderGameProposal[];
}): string | undefined {
  if (session.decidedGameId) {
    return session.proposals.find((proposal) => proposal.gameId === session.decidedGameId)?.game.name;
  }
  const leader = resolveLeadingProposal(session.proposals);
  return leader ? `${leader.game.name}, ${leader.votes} voix` : undefined;
}

export async function sessionMessage(session: {
  date: Date;
  customReminderMessage: string | null;
  createdById: string;
}, kind: "created" | "date" | "reminder", options: {
  creatorName: string;
  gameName?: string;
  recipientName?: string;
  previousDate?: Date;
}): Promise<string> {
  const vars = {
    date: formatDateFr(session.date), heure: toTimeInputValue(session.date),
    createur: options.creatorName,
    ancienne_date: options.previousDate ? formatDateFr(options.previousDate) : "le créneau précédent",
    ancienne_heure: options.previousDate ? toTimeInputValue(options.previousDate) : "l’heure précédente",
    jeu: options.gameName ?? "le jeu à choisir",
    pote: options.recipientName ?? "les invités",
  };
  const category: MessageCategory = kind === "created" ? "SESSION_CREATED"
    : kind === "date" ? "SESSION_MODIFIED"
    : (session.date.getTime() - wallClockNow().getTime()) / 60_000 < 180 ? "REMINDER_2H" : "REMINDER_24H";
  if (kind === "reminder" && session.customReminderMessage) {
    return substituteVariables(session.customReminderMessage, vars);
  }
  return pickMessageTemplate(category, vars);
}
