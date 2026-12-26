"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin";
import { queueRankRoleRollback, queueRankRoleSync, type QueueResult } from "@/lib/discord-rank-roles";
import { rankRolesEnabled } from "@/lib/discord-rank-roles-rules";
import { recordSensitiveOperation } from "@/lib/sensitive-operation-log";
import { checkSharedRateLimit } from "@/lib/shared-rate-limit";

const id = z.string().regex(/^[\w-]{1,191}$/);
const formSchema = z.object({ communityId: id, after: id.nullable(), next: id.nullable() });

const back = (communityId: string | null, params: Record<string, string>): never =>
  redirect(`/admin/roles-discord?${new URLSearchParams({ ...(communityId ? { c: communityId } : {}), ...params })}`);

async function run(formData: FormData, action: "discord.rank_roles_sync" | "discord.rank_roles_rollback", queue: (input: { communityId: string; after: string | null }) => Promise<QueueResult>): Promise<void> {
  const admin = await requireAdmin();
  if (!admin || !rankRolesEnabled()) redirect("/");
  const parsed = formSchema.safeParse({ communityId: formData.get("communityId"), after: formData.get("after") || null, next: formData.get("next") || null });
  if (!parsed.success) {
    await recordSensitiveOperation({ actorId: admin.id, action, outcome: "invalid" });
    return back(null, { r: "invalid" });
  }
  const { communityId, after, next } = parsed.data;
  if (!(await checkSharedRateLimit(admin.id, "rankRoles", { limit: 20, windowMs: 10 * 60_000 }))) {
    await recordSensitiveOperation({ actorId: admin.id, action, communityId, outcome: "rate" });
    return back(communityId, { r: "rate" });
  }
  const result = await queue({ communityId, after });
  const count = result.status === "queued" ? result.count : 0;
  await recordSensitiveOperation({ actorId: admin.id, action, communityId, outcome: result.status === "queued" ? `queued:${count}` : result.status });
  back(communityId, { r: result.status, n: String(count), ...(result.status === "queued" && result.remaining ? { reste: String(result.remaining) } : {}), ...(next ? { suite: next } : {}) });
}

/** Met en file les membres du lot affiché. Le rang, le grade et les rôles sont recalculés côté serveur, jamais lus dans le formulaire. */
export async function syncRankRolesAction(formData: FormData): Promise<void> {
  await run(formData, "discord.rank_roles_sync", ({ communityId, after }) => queueRankRoleSync({ communityId, lot: { after } }));
}

/** Retour arrière du lot affiché : retire seulement les rôles posés par GameNight (mode `rollback`). */
export async function rollbackRankRolesAction(formData: FormData): Promise<void> {
  await run(formData, "discord.rank_roles_rollback", ({ communityId, after }) => queueRankRoleRollback(communityId, after));
}
