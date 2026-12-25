import type { IdeaStatus } from "@prisma/client";

/** Règles PURES de la boîte à idées (V02) : longueurs, états, nettoyage du texte. Aucune I/O. Règles : docs/BOITE_A_IDEES.md. */

export const IDEA_TITLE_MAX = 80;
export const IDEA_BODY_MAX = 500;
export const IDEA_REFUSAL_REASON_MAX = 300;
export const DAILY_IDEA_LIMIT = 3;

export const IDEA_STATUS_LABELS: Record<IdeaStatus, string> = {
  NEW: "nouvelle",
  REVIEWING: "à l'étude",
  ACCEPTED: "acceptée",
  DONE: "faite",
  REFUSED: "refusée",
};

export function isIdeaStatus(value: unknown): value is IdeaStatus {
  return typeof value === "string" && Object.hasOwn(IDEA_STATUS_LABELS, value);
}

export type IdeaSort = "top" | "recent";

/** Espaces normalisés, au plus une ligne vide d'affilée, sans caractère nul (PostgreSQL le refuse). `null` si le texte est vide ou trop long. */
function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\0/g, "").replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return text.length > 0 && text.length <= max ? text : null;
}

export function parseIdea(title: unknown, body: unknown): { title: string; body: string } | null {
  const cleanTitle = typeof title === "string" ? cleanText(title.replace(/\s+/g, " "), IDEA_TITLE_MAX) : null;
  const cleanBody = cleanText(body, IDEA_BODY_MAX);
  return cleanTitle && cleanBody ? { title: cleanTitle, body: cleanBody } : null;
}

/** Une idée refusée porte toujours un mot d'explication ; les autres états n'en gardent aucun. `null` si la demande est invalide. */
export function parseStatusChange(status: unknown, reason: unknown): { status: IdeaStatus; refusalReason: string | null } | null {
  if (!isIdeaStatus(status)) return null;
  if (status !== "REFUSED") return { status, refusalReason: null };
  const refusalReason = cleanText(reason, IDEA_REFUSAL_REASON_MAX);
  return refusalReason ? { status, refusalReason } : null;
}

export function ideaStatusMessage(title: string, status: IdeaStatus, refusalReason: string | null): string {
  return `« ${title} » est maintenant : ${IDEA_STATUS_LABELS[status]}.${refusalReason ? ` Explication : ${refusalReason}` : ""}`;
}
