"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { announceAppUpdate, isAppUpdateAnnounceEnabled, type AppUpdateAnnounceCode } from "@/lib/app-update-announce";
import { recordSensitiveOperation, sensitiveTarget } from "@/lib/sensitive-operation-log";
import { checkSharedRateLimit } from "@/lib/shared-rate-limit";

export async function announceAppUpdateAction(_previous: AppUpdateAnnounceCode | null, formData: FormData): Promise<AppUpdateAnnounceCode> {
  if (!isAppUpdateAnnounceEnabled()) return "disabled";
  const admin = await requireAdmin();
  if (!admin) redirect("/");
  if (!(await checkSharedRateLimit(admin.id, "announceAppUpdate"))) return "rate";
  const { code, updateId } = await announceAppUpdate({ communityId: formData.get("communityId"), fingerprint: formData.get("fingerprint") });
  await recordSensitiveOperation({ actorId: admin.id, action: "discord.app_update_announce", communityId: sensitiveTarget(formData, "communityId"), target: updateId, outcome: code });
  revalidatePath("/admin/nouveautes");
  return code;
}
