import { cache } from "react";
import type { z } from "zod";
import { auth } from "@/auth";
import { writeCommunityIdForUser } from "@/lib/community-stats";
import { getCurrentUser } from "@/lib/current-user";
import { shouldForceRelogin } from "@/lib/force-relogin";
import { prisma } from "@/lib/prisma";
import { RATE_LIMIT_MESSAGE, checkRateLimit, type RateLimitOptions } from "@/lib/rate-limit";

/**
 * Socle commun des lectures et actions « cartes » et « missions » (contrat : docs/CARTES_MISSIONS_ECRANS.md).
 *
 * L'identité vient TOUJOURS de la session et la communauté est la communauté active relue en base : aucun identifiant de membre ou de
 * communauté n'est accepté du client. L'interrupteur est contrôlé en premier, avant la session : éteint, la base n'est pas touchée.
 */

export interface SessionMember {
  userId: string;
  communityId: string;
}

type MemberResolution = { state: "signed_out" } | { state: "not_member" } | ({ state: "ok" } & SessionMember);

/** `getCurrentUser` rend `null` sans session ET sans communauté : on sépare les deux pour que l'écran dise la bonne chose. */
async function hasValidSession(): Promise<boolean> {
  const session = await auth();
  if (!session?.user?.discordId) return false;
  const account = await prisma.user.findUnique({ where: { discordId: session.user.discordId }, select: { forceReloginAt: true } });
  return account !== null && !shouldForceRelogin(account.forceReloginAt, session.user.sessionCreatedAt);
}

async function resolveMember(recordActivity: boolean): Promise<MemberResolution> {
  const user = await getCurrentUser({ recordActivity });
  if (!user) return { state: (await hasValidSession()) ? "not_member" : "signed_out" };
  const communityId = await writeCommunityIdForUser(user.id);
  return communityId === null ? { state: "not_member" } : { state: "ok", userId: user.id, communityId };
}

/** Plusieurs lectures dans le même rendu ne résolvent la session qu'une fois. Une lecture n'est pas une visite : aucune activité écrite. */
const resolveReader = cache(() => resolveMember(false));

/** Réponse d'une lecture. « Vide » = `ok` avec des compteurs à 0 ou des listes vides, jamais confondu avec les trois autres états. */
export type ScreenState<T> = { state: "disabled" } | { state: "signed_out" } | { state: "not_member" } | ({ state: "ok" } & T);

/** `read` rend `null` si l'adhésion a pris fin entre-temps. */
export async function readAsMember<T extends object>(enabled: boolean, read: (member: SessionMember) => Promise<T | null>): Promise<ScreenState<T>> {
  if (!enabled) return { state: "disabled" };
  const member = await resolveReader();
  if (member.state !== "ok") return { state: member.state };
  const data = await read({ userId: member.userId, communityId: member.communityId });
  return data === null ? { state: "not_member" } : { state: "ok", ...data };
}

export type ActionFailureReason = "disabled" | "signed_out" | "not_member" | "rate_limited" | "invalid" | "refused";
/** `error` : phrase française affichable telle quelle. `reason` : pour choisir l'écran ; `refused` = refus d'une règle du jeu. */
export type ActionResult<T> = ({ ok: true } & T) | { ok: false; reason: ActionFailureReason; error: string };
type ServiceResult<T> = ({ ok: true } & T) | { ok: false; error: string };

const FAILURES = {
  disabled: "Cette fonction n'est pas encore ouverte.",
  signed_out: "Connecte-toi pour continuer.",
  not_member: "Tu dois être membre actif d'une communauté pour continuer.",
  rate_limited: RATE_LIMIT_MESSAGE,
  invalid: "Cette demande n'est pas valide.",
} as const satisfies Record<Exclude<ActionFailureReason, "refused">, string>;

function failure(reason: keyof typeof FAILURES): { ok: false; reason: ActionFailureReason; error: string } {
  return { ok: false, reason, error: FAILURES[reason] };
}

export interface MemberActionOptions<I> {
  /** Clé de limite de débit, propre à l'action. */
  name: string;
  enabled: boolean;
  schema: z.ZodType<I>;
  input: unknown;
  rateLimit?: RateLimitOptions;
}

/** Ordre : interrupteur, session, débit, entrée, puis règle métier. Une erreur inattendue remonte (jamais avalée). */
export async function runMemberAction<I, T extends object>(
  options: MemberActionOptions<I>, work: (member: SessionMember, input: I) => Promise<ServiceResult<T>>,
): Promise<ActionResult<T>> {
  if (!options.enabled) return failure("disabled");
  const member = await resolveMember(true);
  if (member.state !== "ok") return failure(member.state);
  if (!checkRateLimit(member.userId, options.name, options.rateLimit)) return failure("rate_limited");
  const input = options.schema.safeParse(options.input);
  if (!input.success) return failure("invalid");
  const result = await work({ userId: member.userId, communityId: member.communityId }, input.data);
  return result.ok ? result : { ok: false, reason: "refused", error: result.error };
}
