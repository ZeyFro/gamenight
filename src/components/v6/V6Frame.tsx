import type { ReactNode } from "react";
import type { User } from "@prisma/client";
import { CommunitySwitcher } from "@/components/CommunitySwitcher";
import { NotificationBell } from "@/components/NotificationBell";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { getAppUpdates, isFactionCardPossible } from "@/lib/app-updates";
import type { Appearance } from "@/lib/appearance";
import { boostersEnabled } from "@/lib/booster-support";
import { getChatMessages } from "@/lib/chat";
import { getActiveCommunityState, isCommunityPickerEnabled, listPickableCommunities } from "@/lib/community-picker";
import { withCommunityReadContext } from "@/lib/community-read-context";
import { writeCommunityIdForUser } from "@/lib/community-stats";
import { isFactionWarEnabled } from "@/lib/faction-war/config";
import { isNotificationCenterEnabled } from "@/lib/game-ping-optin";
import { isIdeaBoxEnabled } from "@/lib/idea-box/config";
import { isNavTowerEnabled } from "@/lib/launch-texts";
import { isMiniGamesEnabled } from "@/lib/mini-games/config";
import type { CommunityProgress } from "@/lib/member-stats";
import { hasMissionChestReady } from "@/lib/missions/mission-service";
import { isMissionsEnabled } from "@/lib/missions/config";
import { getUnreadNotificationCount, groupNotifications, listRecentNotifications } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { isSeasonPassEnabled } from "@/lib/season-pass/config";
import { SKIP_LINK_TARGET_ID, isSkipLinkEnabled } from "@/lib/skip-link";
import { isTcgEnabled } from "@/lib/tcg/config";
import { levelForXp } from "@/lib/xp";
import { isYearRecapEnabled } from "@/lib/year-recap/config";
import { V6Shell } from "./V6Shell";
import { V6Updates } from "./V6Updates";

const Bell = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2.2 2.2 0 0 0 4 0" /></svg>;
const Talk = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-11 6.6L4 20l1.6-4.4A7.5 7.5 0 1 1 20 11.5Z" /></svg>;

interface V6FrameProps {
  /** Membre déjà lu par le layout : le cadre ne le relit pas. */
  user: User & CommunityProgress;
  appearance: Appearance;
  whatsNewLatestAt: string | null;
  footer: ReactNode;
  children: ReactNode;
}

/** Lectures du cadre V6 (les mêmes que l'ancien en-tête, plus le coffre). Il ne fait que lire : aucune visite n'est enregistrée ici. */
export async function V6Frame(props: V6FrameProps) {
  return withCommunityReadContext(() => renderFrame(props));
}

async function renderFrame({ user, appearance, whatsNewLatestAt, footer, children }: V6FrameProps) {
  const pickerEnabled = isCommunityPickerEnabled();
  const [communities, state, unreadCount, notifications, chatMessages, missionsReady, factions] = await Promise.all([
    pickerEnabled ? listPickableCommunities(user.id) : [],
    pickerEnabled ? getActiveCommunityState(user.id) : null,
    getUnreadNotificationCount(user.id),
    listRecentNotifications(user.id, 20).then((recent) => groupNotifications(recent, user.id)),
    getChatMessages(null, user.id),
    chestReady(user.id),
    factionsOpen(user.id),
  ]);
  const communityId = state?.kind === "single" || state?.kind === "chosen" ? state.communityId : null;
  const shell = (
    <V6Shell
      identity={{ name: user.discordName, avatar: user.discordAvatar, level: levelForXp(user.xpLifetime) }}
      balance={user.xpBalance}
      missionsReady={missionsReady}
      features={{ tower: isNavTowerEnabled(), cards: isTcgEnabled(), missions: isMissionsEnabled(), pass: isSeasonPassEnabled(), notifications: isNotificationCenterEnabled(), recap: isYearRecapEnabled(), factions, miniGames: isMiniGamesEnabled(), ideas: isIdeaBoxEnabled(), boosters: boostersEnabled() }}
      appearance={appearance}
      whatsNewLatestAt={whatsNewLatestAt}
      switcher={pickerEnabled ? <CommunitySwitcher communities={communities} currentId={communityId} /> : undefined}
      communityId={communityId}
      tools={<>
        <ChatPanel key={`chat:${communityId ?? "none"}`} currentUserId={user.id} currentUserName={user.discordName} currentUserAvatar={user.discordAvatar} currentUserColor={user.color} initialMessages={chatMessages} icon={<Talk />} />
        <NotificationBell key={`notifications:${communityId ?? "none"}`} initialUnreadCount={unreadCount} notifications={notifications} centerHref={isNotificationCenterEnabled() ? "/notifications" : undefined} icon={<Bell />} />
      </>}
      footer={footer}
      mainId={isSkipLinkEnabled() ? SKIP_LINK_TARGET_ID : undefined}
    >
      {children}
    </V6Shell>
  );
  // Fenêtre « Les nouveautés » (V01) : éteinte, le cadre est rendu tel quel.
  const updates = getAppUpdates(user.createdAt, await familiesOpen(user.id));
  return updates ? <V6Updates {...updates}>{shell}</V6Updates> : shell;
}

/** Familles ouvertes sur le serveur affiché : lu seulement si la guerre des factions est allumée. */
async function familiesOpen(userId: string): Promise<boolean> {
  if (!isFactionCardPossible()) return false;
  const communityId = await writeCommunityIdForUser(userId);
  if (communityId === null) return false;
  const community = await prisma.community.findUnique({ where: { id: communityId }, select: { communityTeamsEnabled: true } });
  return community?.communityTeamsEnabled ?? false;
}

async function chestReady(userId: string): Promise<boolean> {
  if (!isMissionsEnabled()) return false;
  const communityId = await writeCommunityIdForUser(userId);
  return communityId !== null && hasMissionChestReady(userId, communityId, new Date());
}

/** « Factions » demande l'interrupteur ET les familles ouvertes sur le serveur affiché : sinon la page ne sert à rien (#1080). */
async function factionsOpen(userId: string): Promise<boolean> {
  if (!isFactionWarEnabled()) return false;
  const communityId = await writeCommunityIdForUser(userId);
  if (communityId === null) return false;
  const community = await prisma.community.findUnique({ where: { id: communityId }, select: { communityTeamsEnabled: true } });
  return community?.communityTeamsEnabled ?? false;
}
