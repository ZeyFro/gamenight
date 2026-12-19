import type { MessageCategory } from "@prisma/client";
import { pickMessageTemplate, substituteVariables } from "@/lib/message-templates";
import { formatDateFr, toTimeInputValue, wallClockNow } from "@/lib/wallclock";

export type ReminderGameProposal = {
  gameId: string;
  game: { name: string };
  votes: readonly unknown[];
};

/**
 * Nom du jeu affiché dans un rappel Discord : le jeu décidé s'il existe,
 * sinon le jeu en tête du vote encore ouvert avec son nombre de voix
 * (ex. « Valheim en tête, 2 voix »). `undefined` quand aucun vote n'existe
 * encore : `sessionMessage` garde alors « le jeu à choisir ».
 */
export function reminderGameLabel(session: {
  decidedGameId: string | null;
  proposals: readonly ReminderGameProposal[];
}): string | undefined {
  if (session.decidedGameId) {
    return session.proposals.find((proposal) => proposal.gameId === session.decidedGameId)?.game.name;
  }
  const leader = session.proposals
    .map((proposal) => ({ name: proposal.game.name, votes: proposal.votes.length }))
    .filter((proposal) => proposal.votes > 0)
    // Départage déterministe à égalité : ordre alphabétique du nom du jeu.
    .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name, "fr"))[0];
  return leader ? `${leader.name} en tête, ${leader.votes} voix` : undefined;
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
