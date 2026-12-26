import { z } from "zod";
import { dateStringSchema, timeStringSchema } from "@/lib/validations";

/** Brouillon transmis par l'adresse (lien Discord, « Préparer une soirée ») : des identifiants, jamais la phrase. Il ne fait que préremplir. */
export interface AssistantPrefill { gameId: string | null; date: string | null; time: string | null; guestIds: string[]; communityId: string | null }
type Params = Record<string, string | string[] | undefined>;

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const MAX_GUESTS = 25;

export function assistantHref({ gameId, date, time, guestIds = [], communityId }: Partial<AssistantPrefill>): string {
  const params = new URLSearchParams({ soiree: "1" });
  if (gameId) params.set("jeu", gameId);
  if (date) params.set("date", date);
  if (time) params.set("heure", time);
  if (guestIds.length) params.set("avec", guestIds.slice(0, MAX_GUESTS).join(","));
  if (communityId) params.set("serveur", communityId);
  return `/assistant?${params}`;
}

/** `null` sans brouillon dans l'adresse. Une valeur mal formée est ignorée ; les droits sont revérifiés par la page puis par la création. */
export function readAssistantPrefill(params: Params): AssistantPrefill | null {
  if (params.soiree !== "1") return null;
  const read = <T>(schema: z.ZodType<T>, value: unknown) => schema.safeParse(value).data ?? null;
  return {
    gameId: read(id, params.jeu), date: read(dateStringSchema, params.date), time: read(timeStringSchema, params.heure), communityId: read(id, params.serveur),
    guestIds: typeof params.avec === "string" ? params.avec.split(",").slice(0, MAX_GUESTS).filter((value) => id.safeParse(value).success) : [],
  };
}
