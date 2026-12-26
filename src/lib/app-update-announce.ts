import "server-only";
import { createHash } from "node:crypto";
import type { DeliveryStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { openAppUpdates, type AppUpdateView } from "@/lib/app-updates";
import { resolveSessionAnnounceConfig } from "@/lib/community-channels";
import { ACCENT_COLOR, type DiscordEmbed } from "@/lib/discord";
import { gameNightLine } from "@/lib/discord-links";
import { createNotificationEvent, enqueueDelivery } from "@/lib/notification-delivery";
import { kickNotificationExecutor } from "@/lib/notification-executor-kick";
import { isVercelPreview } from "@/lib/preview-safety";
import { prisma } from "@/lib/prisma";
import { isV6Enabled } from "@/lib/v6";

/**
 * Annonce Discord d'une mise à jour de l'app (V01), déclenchée par un admin sur `/admin/nouveautes`, jamais seule. Passe par la file
 * existante (`COMMUNITY_SYSTEM_ANNOUNCE`, salon des soirées du serveur). Aucune mention. Mode d'emploi : docs/ANNONCE_NOUVEAUTES.md.
 */
const EVENT_TYPE = "COMMUNITY_SYSTEM_ANNOUNCE";
/** Limites d'un encart Discord. */
const TITLE_MAX = 256;
const DESCRIPTION_MAX = 4096;
const MORE = "• Et d’autres nouveautés dans l’app.";

/** `APP_UPDATE_ANNOUNCE_ENABLED`, éteint par défaut. Les nouveautés décrivent la V6 : sans elle, rien à annoncer. */
export function isAppUpdateAnnounceEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.APP_UPDATE_ANNOUNCE_ENABLED === "true" && isV6Enabled(env);
}

/** Réglages du bot sans lesquels rien ne partirait. */
export function missingBotSettings(env: Record<string, string | undefined> = process.env): string[] {
  return [
    ...["NOTIFICATION_EXECUTOR_ENABLED", "DISCORD_BOT_SESSION_ANNOUNCE_ENABLED"].filter((name) => env[name] !== "true"),
    ...(env.DISCORD_BOT_TOKEN?.trim() ? [] : ["DISCORD_BOT_TOKEN"]),
  ];
}

/** Message exact, le même pour l'aperçu et pour l'envoi. Trop long : on retire des lignes entières, jamais un bout de phrase ni le lien. */
export function buildAppUpdateEmbed(update: Pick<AppUpdateView, "title" | "dateLabel" | "cards">, linkLine: string): DiscordEmbed {
  const lines = update.cards.map(({ title, text }) => `• **${title}** : ${text}`);
  const compose = (list: string[]) => [`Mise à jour du ${update.dateLabel}`, list.join("\n"), linkLine].join("\n\n");
  let description = compose(lines);
  for (let kept = lines.length - 1; description.length > DESCRIPTION_MAX && kept >= 0; kept--) description = compose([...lines.slice(0, kept), MORE]);
  return { title: update.title.slice(0, TITLE_MAX), description, color: ACCENT_COLOR };
}

export interface AppUpdateAnnouncement { updateId: string; embed: DiscordEmbed; fingerprint: string }

/** Dernière mise à jour montrable. `no_origin` : adresse de l'app inconnue ou instance isolée, un lien faux ne part jamais. */
export function currentAppUpdateAnnouncement(): AppUpdateAnnouncement | "nothing" | "no_origin" {
  const update = openAppUpdates()[0];
  if (!update) return "nothing";
  const linkLine = isVercelPreview() ? null : gameNightLine("/");
  if (!linkLine) return "no_origin";
  const embed = buildAppUpdateEmbed(update, linkLine);
  return { updateId: update.id, embed, fingerprint: createHash("sha256").update(JSON.stringify([update.id, embed])).digest("hex") };
}

/** `occurrence` vide : la purge technique n'efface jamais ces livraisons, la date d'envoi reste consultable. */
const eventKey = (updateId: string, communityId: string) =>
  ({ category: "REWARD", eventType: EVENT_TYPE, sourceId: `app-update:${updateId}:${communityId}`, occurrence: "" }) as const;

const storedPayload = z.object({ embed: z.object({ title: z.string(), description: z.string() }) });
export type AppUpdateMessage = z.infer<typeof storedPayload>["embed"];

export interface AppUpdateServer {
  id: string;
  name: string;
  channelReady: boolean;
  /** `status` null : événement gardé, livraison effacée. `retry` : seulement pour un envoi en échec. */
  announced: { requestedAt: Date; status: DeliveryStatus | null; sentAt: Date | null; retry: { deliveryId: string; message: AppUpdateMessage } | null } | null;
}

export async function listAppUpdateServers(updateId: string): Promise<AppUpdateServer[]> {
  const communities = await prisma.community.findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }] });
  const events = await prisma.notificationEvent.findMany({
    where: { OR: communities.map(({ id }) => eventKey(updateId, id)) },
    select: { sourceId: true, createdAt: true, payload: true, deliveries: { select: { id: true, status: true, sentAt: true }, orderBy: { sequence: "desc" }, take: 1 } },
  });
  const bySource = new Map(events.map((event) => [event.sourceId, event]));
  return Promise.all(communities.map(async ({ id, name }) => {
    const event = bySource.get(eventKey(updateId, id).sourceId);
    const delivery = event?.deliveries[0];
    const payload = delivery?.status === "FAILED" ? storedPayload.safeParse(event?.payload) : null;
    return {
      id, name,
      channelReady: (await resolveSessionAnnounceConfig(id)) !== null,
      announced: event ? { requestedAt: event.createdAt, status: delivery?.status ?? null, sentAt: delivery?.sentAt ?? null, retry: delivery && payload?.success ? { deliveryId: delivery.id, message: payload.data.embed } : null } : null,
    };
  }));
}

const announceInput = z.object({ communityId: z.string().min(1).max(191), fingerprint: z.string().regex(/^[0-9a-f]{64}$/) });

export type AppUpdateAnnounceCode = "announced" | "already" | "retried" | "not_failed" | "disabled" | "bot_off" | "no_origin" | "nothing" | "invalid" | "changed" | "unavailable" | "no_channel" | "rate";

/**
 * Enfile l'annonce, une seule fois par mise à jour et par serveur. La ligne du serveur est verrouillée et l'événement sert de preuve :
 * s'il existe, rien n'est enfilé, donc aucun rejeu ne réarme ni ne recrée une livraison. L'appelant a vérifié `requireAdmin`.
 */
export async function announceAppUpdate(input: { communityId: unknown; fingerprint: unknown }): Promise<{ code: AppUpdateAnnounceCode; updateId: string | null }> {
  const refuse = (code: AppUpdateAnnounceCode, updateId: string | null = null) => ({ code, updateId });
  if (!isAppUpdateAnnounceEnabled()) return refuse("disabled");
  const parsed = announceInput.safeParse(input);
  if (!parsed.success) return refuse("invalid");
  const { communityId, fingerprint } = parsed.data;
  if (missingBotSettings().length > 0) return refuse("bot_off");
  const announcement = currentAppUpdateAnnouncement();
  if (typeof announcement === "string") return refuse(announcement);
  const { updateId, embed } = announcement;
  // Une fonction allumée ou un texte corrigé depuis l'aperçu : l'admin relit avant d'envoyer.
  if (fingerprint !== announcement.fingerprint) return refuse("changed", updateId);
  const channelReady = (await resolveSessionAnnounceConfig(communityId)) !== null;

  const code = await prisma.$transaction(async (tx): Promise<AppUpdateAnnounceCode> => {
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Community" WHERE id = ${communityId} AND status = 'ACTIVE' FOR UPDATE`;
    if (locked.length === 0) return "unavailable";
    const key = eventKey(updateId, communityId);
    if (await tx.notificationEvent.findUnique({ where: { category_eventType_sourceId_occurrence: key }, select: { id: true } })) return "already";
    if (!channelReady) return "no_channel";
    const event = await createNotificationEvent({ ...key, communityId, payload: { channelCategory: "SESSION", embed } as unknown as Prisma.InputJsonValue }, tx);
    await enqueueDelivery({
      eventId: event.id, channel: "DISCORD_CHANNEL", transport: "BOT", operation: "SEND",
      recipientKey: `community:${communityId}`, targetSlot: `community:${communityId}:REWARD:${event.id}:announce`,
    }, tx);
    return "announced";
  });
  return { code, updateId };
}

const retryInput = z.object({ communityId: z.string().min(1).max(191), deliveryId: z.string().min(1).max(191) });

/**
 * Relance la MÊME livraison, seulement si elle est en échec : jamais envoyée, ni en attente, ni en cours. La mise à jour conditionnelle
 * est atomique, un second clic ne trouve plus d'échec. L'admin de l'app n'a pas à être membre du serveur (`requireAdmin` chez l'appelant).
 */
export async function retryAppUpdate(input: { communityId: unknown; deliveryId: unknown }): Promise<{ code: AppUpdateAnnounceCode; updateId: string | null }> {
  const refuse = (code: AppUpdateAnnounceCode, updateId: string | null = null) => ({ code, updateId });
  if (!isAppUpdateAnnounceEnabled()) return refuse("disabled");
  const parsed = retryInput.safeParse(input);
  if (!parsed.success) return refuse("invalid");
  const { communityId, deliveryId } = parsed.data;
  if (missingBotSettings().length > 0) return refuse("bot_off");
  const announcement = currentAppUpdateAnnouncement();
  if (typeof announcement === "string") return refuse(announcement);
  const { updateId } = announcement;
  const community = await prisma.community.findUnique({ where: { id: communityId }, select: { status: true } });
  if (community?.status !== "ACTIVE") return refuse("unavailable", updateId);
  if ((await resolveSessionAnnounceConfig(communityId)) === null) return refuse("no_channel", updateId);
  const { count } = await prisma.notificationDelivery.updateMany({
    where: { id: deliveryId, status: "FAILED", sentAt: null, discordMessageId: null, event: { ...eventKey(updateId, communityId), communityId } },
    data: { status: "PENDING", attempts: 0, nextAttemptAt: null, errorClass: null, lastError: null, reservedBy: null, reservationToken: null, reservedUntil: null },
  });
  if (count === 0) return refuse("not_failed", updateId);
  kickNotificationExecutor();
  return { code: "retried", updateId };
}
