import { Prisma, type IdeaStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { effectiveCommunityRole } from "@/lib/community-staff-role";
import { DAILY_CREATION_WINDOW_MS } from "@/lib/creation-quota";
import { normalizeSensitiveOperation, type SensitiveOperation } from "@/lib/sensitive-operation-log";
import { checkSharedRateLimit } from "@/lib/shared-rate-limit";
import { isIdeaBoxEnabled } from "./config";
import { DAILY_IDEA_LIMIT, ideaStatusMessage, parseIdea, parseStatusChange, type IdeaSort } from "./rules";

/**
 * Boîte à idées (V02) : lecture et écritures. Écran : `/idees` (V6).
 *
 * Toute fonction part d'un membre ACTIF d'un serveur ACTIF et ne touche que les idées de ce serveur : une idée d'ailleurs, supprimée ou masquée
 * répond toujours `not_found`. Éteint (`IDEA_BOX_ENABLED`), aucune requête.
 */

export interface IdeaMember {
  userId: string;
  communityId: string;
}

type Denied = "disabled" | "not_member";
type Work<T> = (scopedDb: Prisma.TransactionClient, isAdmin: boolean, tx: Prisma.TransactionClient) => Promise<T>;

async function asMember<T>({ userId, communityId }: IdeaMember, work: Work<T>): Promise<T | Denied> {
  if (!isIdeaBoxEnabled()) return "disabled";
  return prisma.$transaction(async (tx) => {
    // Ces verrous empêchent un départ ou une suspension entre la vérification et l'écriture.
    const [community] = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM "Community" WHERE id = ${communityId} FOR SHARE`;
    const [membership] = await tx.$queryRaw<{ status: string; role: string }[]>`SELECT status, role FROM "Membership" WHERE "communityId" = ${communityId} AND "userId" = ${userId} FOR SHARE`;
    if (community?.status !== "ACTIVE" || membership?.status !== "ACTIVE") return "not_member";
    const role = await effectiveCommunityRole(tx, userId, membership.role);
    return work(scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false }), role === "OWNER" || role === "ADMIN", tx);
  });
}

export const IDEAS_PER_PAGE = 20;

export interface IdeaView {
  id: string;
  title: string;
  body: string;
  status: IdeaStatus;
  refusalReason: string | null;
  createdAt: Date;
  author: { name: string; discordAvatar: string | null };
  isMine: boolean;
  /** L'auteur peut encore modifier ou supprimer. */
  canEdit: boolean;
  supports: number;
  supportedByMe: boolean;
  /** Toujours faux pour un membre : seuls les admins reçoivent les idées masquées. */
  hidden: boolean;
}

export interface IdeaList {
  ideas: IdeaView[];
  hasMore: boolean;
  isAdmin: boolean;
  /** L'idée demandée en plus de la liste, quelle que soit sa page ; `null` si elle est introuvable, `undefined` si aucune n'est demandée. */
  focus?: IdeaView | null;
}

/** « top » : idées faites et refusées après toutes les autres, puis par soutiens. */
export async function listIdeas(member: IdeaMember, sort: IdeaSort = "top", page = 1, focusId?: string): Promise<IdeaList | Denied> {
  const { userId, communityId } = member;
  const skip = (Math.max(1, Math.trunc(page) || 1) - 1) * IDEAS_PER_PAGE;
  return asMember(member, async (scopedDb, isAdmin, tx) => {
    // Prisma ne sait pas trier sur « close ou non » : l'ordre vient de SQL, le contenu du client limité au serveur.
    const top = Prisma.sql`(idea.status IN ('DONE', 'REFUSED')), (SELECT count(*) FROM "IdeaSupport" support WHERE support."ideaId" = idea.id) DESC,`;
    const order = await tx.$queryRaw<{ id: string }[]>`
      SELECT idea.id FROM "Idea" idea
      WHERE idea."communityId" = ${communityId} ${isAdmin ? Prisma.empty : Prisma.sql`AND idea."hiddenAt" IS NULL`}
      ORDER BY ${sort === "top" ? top : Prisma.empty} idea."createdAt" DESC, idea.id DESC
      LIMIT ${IDEAS_PER_PAGE + 1} OFFSET ${skip}`;
    const pageIds = order.slice(0, IDEAS_PER_PAGE).map(({ id }) => id);
    const rows = await scopedDb.idea.findMany({
      where: { communityId, id: { in: focusId ? [...pageIds, focusId] : pageIds }, ...(isAdmin ? {} : { hiddenAt: null }) },
      include: {
        author: { select: { discordName: true, discordAvatar: true } },
        supports: { where: { userId }, select: { userId: true } },
        _count: { select: { supports: true } },
      },
    });
    const views = new Map(rows.map((row): [string, IdeaView] => [row.id, {
      id: row.id, title: row.title, body: row.body, status: row.status, refusalReason: row.refusalReason, createdAt: row.createdAt,
      author: { name: row.author.discordName, discordAvatar: row.author.discordAvatar },
      isMine: row.authorId === userId,
      canEdit: row.authorId === userId && row.status === "NEW" && row.hiddenAt === null,
      supports: row._count.supports,
      supportedByMe: row.supports.length > 0,
      hidden: row.hiddenAt !== null,
    }]));
    return {
      ideas: pageIds.flatMap((id) => views.get(id) ?? []),
      hasMore: order.length > IDEAS_PER_PAGE,
      isAdmin,
      ...(focusId ? { focus: views.get(focusId) ?? null } : {}),
    };
  });
}

/** Le quota (3 par jour, toutes communautés) est compté dans la transaction ; supprimer une idée ne le rend pas. */
export async function createIdea(member: IdeaMember, title: unknown, body: unknown): Promise<{ id: string } | "invalid" | "daily_limit" | Denied> {
  const { userId, communityId } = member;
  return asMember(member, async (scopedDb, _isAdmin, tx) => {
    const data = parseIdea(title, body);
    if (!data) return "invalid";
    const allowed = await checkSharedRateLimit(userId, "dailyCreateIdea", { limit: DAILY_IDEA_LIMIT, windowMs: DAILY_CREATION_WINDOW_MS }, Date.now(), tx);
    if (!allowed) return "daily_limit";
    return scopedDb.idea.create({ data: { ...data, communityId, authorId: userId }, select: { id: true } });
  });
}

/** Ce que l'auteur peut encore modifier ou supprimer : son idée, « nouvelle » et non masquée. */
const editable = ({ userId, communityId }: IdeaMember, id: string) => ({ id, communityId, authorId: userId, status: "NEW" as const, hiddenAt: null });

export async function updateIdea(member: IdeaMember, ideaId: string, title: unknown, body: unknown): Promise<"updated" | "invalid" | "not_editable" | Denied> {
  return asMember(member, async (scopedDb) => {
    const data = parseIdea(title, body);
    if (!data) return "invalid";
    const { count } = await scopedDb.idea.updateMany({ where: editable(member, ideaId), data });
    return count > 0 ? "updated" : "not_editable";
  });
}

export async function deleteIdea(member: IdeaMember, ideaId: string): Promise<"deleted" | "not_editable" | Denied> {
  return asMember(member, async (scopedDb) => {
    const { count } = await scopedDb.idea.deleteMany({ where: editable(member, ideaId) });
    return count > 0 ? "deleted" : "not_editable";
  });
}

/** Soutient (`true`) ou retire son soutien (`false`). Rejouable : demander deux fois la même chose ne change rien. */
export async function setIdeaSupport(member: IdeaMember, ideaId: string, supported: boolean): Promise<"supported" | "removed" | "own_idea" | "not_found" | Denied> {
  const { userId, communityId } = member;
  return asMember(member, async (scopedDb, _isAdmin, tx) => {
    // FOR SHARE : l'auteur ne peut pas supprimer l'idée pendant l'ajout du soutien.
    const [idea] = await tx.$queryRaw<{ authorId: string }[]>`SELECT "authorId" FROM "Idea" WHERE id = ${ideaId} AND "communityId" = ${communityId} AND "hiddenAt" IS NULL FOR SHARE`;
    if (!idea) return "not_found";
    if (idea.authorId === userId) return "own_idea";
    if (!supported) {
      await scopedDb.ideaSupport.deleteMany({ where: { communityId, ideaId, userId } });
      return "removed";
    }
    await scopedDb.ideaSupport.createMany({ data: [{ communityId, ideaId, userId }], skipDuplicates: true });
    return "supported";
  });
}

function journal(tx: Prisma.TransactionClient, { userId, communityId }: IdeaMember, action: SensitiveOperation, target: string, outcome: string) {
  return tx.sensitiveOperationLog.create({ data: normalizeSensitiveOperation({ actorId: userId, action, communityId, target, outcome }) });
}

/**
 * Change l'état (admins). L'auteur reçoit une notification dans l'app par changement d'état, écrite dans la même transaction : jamais de
 * doublon, et ni push ni Discord. Corriger seulement l'explication d'un refus ne le prévient pas une seconde fois.
 */
export async function setIdeaStatus(
  member: IdeaMember, ideaId: string, status: unknown, reason?: unknown,
): Promise<"changed" | "unchanged" | "invalid" | "forbidden" | "not_found" | Denied> {
  const { communityId } = member;
  return asMember(member, async (scopedDb, isAdmin, tx) => {
    if (!isAdmin) return "forbidden";
    const next = parseStatusChange(status, reason);
    if (!next) return "invalid";
    // FOR UPDATE : deux admins simultanés passent l'un après l'autre, le second voit l'état du premier.
    await tx.$queryRaw`SELECT id FROM "Idea" WHERE id = ${ideaId} AND "communityId" = ${communityId} FOR UPDATE`;
    const idea = await scopedDb.idea.findFirst({ where: { id: ideaId, communityId, hiddenAt: null }, select: { authorId: true, title: true, status: true, refusalReason: true } });
    if (!idea) return "not_found";
    if (idea.status === next.status && idea.refusalReason === next.refusalReason) return "unchanged";
    await scopedDb.idea.update({ where: { id: ideaId, communityId }, data: next });
    if (idea.status !== next.status) {
      // `relatedSessionId` est un identifiant libre : ici celui de l'idée, lu par `notificationHref` pour ce type seulement.
      await scopedDb.notification.create({
        data: { communityId, userId: idea.authorId, type: "IDEA_STATUS", title: "💡 Ton idée a avancé", message: ideaStatusMessage(idea.title, next.status, next.refusalReason), relatedSessionId: ideaId },
      });
    }
    await journal(tx, member, "idea.status", ideaId, next.status.toLowerCase());
    return "changed";
  });
}

/** Masque une idée (admins), ou la rend visible à nouveau. L'auteur n'est pas prévenu. */
export async function setIdeaHidden(member: IdeaMember, ideaId: string, hidden: boolean): Promise<"changed" | "unchanged" | "forbidden" | "not_found" | Denied> {
  const { communityId } = member;
  return asMember(member, async (scopedDb, isAdmin, tx) => {
    if (!isAdmin) return "forbidden";
    const { count } = await scopedDb.idea.updateMany({
      where: { id: ideaId, communityId, hiddenAt: hidden ? null : { not: null } },
      data: { hiddenAt: hidden ? new Date() : null },
    });
    if (count === 0) return (await scopedDb.idea.count({ where: { id: ideaId, communityId } })) > 0 ? "unchanged" : "not_found";
    await journal(tx, member, "idea.hide", ideaId, hidden ? "hidden" : "visible");
    return "changed";
  });
}
