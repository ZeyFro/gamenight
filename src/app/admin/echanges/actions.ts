"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { checkRateLimit } from "@/lib/rate-limit";
import { recordSensitiveOperation, sensitiveTarget } from "@/lib/sensitive-operation-log";
import { isCardTradesActive } from "@/lib/tcg/config";
import { closeTradeReport } from "@/lib/tcg/trade-service";
import { memberIdSchema } from "@/lib/validations";

export async function closeTradeReportAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  if (!admin || !isCardTradesActive() || !checkRateLimit(admin.id, "closeTradeReport", { limit: 30 })) return;
  const id = memberIdSchema.safeParse(sensitiveTarget(formData));
  if (!id.success) return;
  const closed = await closeTradeReport(id.data, admin.id);
  await recordSensitiveOperation({ actorId: admin.id, action: "cards.trade_report_close", target: id.data, outcome: closed ? "ok" : "not_found" });
  revalidatePath("/admin/echanges");
}
