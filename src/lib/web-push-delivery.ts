import { EXTERNAL_TIMEOUT_MS } from "@/lib/external-timeout";
import { sendNotification } from "web-push";
import { isVercelPreview } from "@/lib/preview-safety";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { webPushConfig, webPushConfigIssue, webPushIssueMessage } from "@/lib/web-push-config";

export type WebPushPayload = { title: string; body: string; url: string };

export async function sendUserWebPush(userId: string, payload: WebPushPayload): Promise<void> {
  if (isVercelPreview()) return;
  const config = webPushConfig(process.env);
  if (!config) {
    const issue = webPushConfigIssue(process.env);
    if (issue && issue.code !== "disabled") logger.warn("web-push", webPushIssueMessage(issue), { variables: issue.variables });
    return;
  }

  const subscriptions = await prisma.webPushSubscription.findMany({
    where: { userId },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });
  for (const subscription of subscriptions) {
    try {
      await sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
        JSON.stringify(payload),
        { vapidDetails: config, TTL: 60, urgency: "normal", timeout: EXTERNAL_TIMEOUT_MS }
      );
    } catch (error) {
      const statusCode = typeof error === "object" && error !== null && "statusCode" in error
        ? Number((error as { statusCode: unknown }).statusCode)
        : null;
      if (statusCode === 404 || statusCode === 410) {
        await prisma.webPushSubscription.deleteMany({ where: { id: subscription.id, userId } });
      } else {
        logger.warn("web-push", "Échec de livraison push, abonnement conservé.", { userId, statusCode, error: error instanceof Error ? error.name : undefined });
      }
    }
  }
}
