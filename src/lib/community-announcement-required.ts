import { prisma } from "@/lib/prisma";
import { DEFAULT_COMMUNITY_SLUG } from "@/lib/default-community";

export const ANNOUNCEMENT_REQUIRED_MESSAGE =
  "Ce serveur n'a pas encore de salon d'annonce. Un admin du serveur doit lancer /gamenight setup sur Discord, puis tu pourras réessayer.";

export class AnnouncementRequiredError extends Error {
  constructor() {
    super(ANNOUNCEMENT_REQUIRED_MESSAGE);
  }
}

/** Dans un `catch` d'action : le refus devient un message affichable (pas de 500), toute autre erreur est relancée. */
export function announcementRefusal(error: unknown): { error: string } {
  if (error instanceof AnnouncementRequiredError) return { error: error.message };
  throw error;
}

/** A nondefault creation cannot fall through to the historical webhook. */
export async function requireCommunityBotAnnouncement(communityId: string | null, viaBot: boolean): Promise<void> {
  if (!communityId || viaBot) return;
  const community = await prisma.community.findUnique({ where: { id: communityId }, select: { slug: true } });
  if (community?.slug !== DEFAULT_COMMUNITY_SLUG) {
    throw new AnnouncementRequiredError();
  }
}
