import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getMemberStats } from "@/lib/member-stats";
import { getTowerProgress } from "@/lib/tower-progression";
import { getTowerPersonalProgress } from "@/lib/tower-personal-progress";
import { rankForLevel, titleForLevel } from "@/lib/xp";
import { loadProfilePresentation, type ProfilePresentation } from "@/lib/profile-customization";
import { findBannerUrlProblem } from "@/lib/banner-url";
import { bannerUrlForDiscord, isBannerAnimationLevelEnabled } from "@/lib/banner-animation";
import { getProfileVisibility, isProfileVisibilityEnabled } from "@/lib/profile-visibility";

/**
 * Vue « profil communautaire » réutilisable par Discord (`/profil`) — même
 * source de vérité que la page `/ascension` :
 * - étage de progression et niveau : `getTowerProgress` (barème XP existant,
 *   `Community.towerLevelsPerFloor`) ;
 * - étages gagnés via les défis : `getTowerPersonalProgress` (uniquement si
 *   `TOWER_CHALLENGES_ENABLED`, comme la page pote) ;
 * - XP : `getMemberStats` (XP de la communauté, jamais `User.xpTotal` global).
 *
 * Aucune écriture, aucun nouveau barème, aucun mélange XP / étages / badges.
 * Lecture seule : un non-membre de la communauté Discord ne voit rien.
 */
export interface CommunityProfileView {
  communityName: string;
  displayName: string;
  level: number;
  levelTitle: string;
  rankName: string;
  floor: number;
  xpTotal: number;
  /** XP à vie (E01) : base du niveau, du grade et de l'étage. */
  xpLifetime: number;
  xpToNextFloor: number;
  /** `null` quand les défis Tower sont éteints : on n'affiche pas un zéro trompeur. */
  floorsWon: string | null;
  badges: number;
  games: number;
  visuals?: {
    bannerUrl: string | null;
    color: string | null;
    tags: string[];
    presentation: ProfilePresentation | null;
  } | null;
  teams: Array<{ name: string; game: string; captain: boolean; members: number; maxMembers: number }>;
}

export type CommunityProfileResult =
  | { status: "PROFILE"; profile: CommunityProfileView }
  | { status: "NOT_MEMBER" }
  | { status: "INVALID" };

const snowflake = z.string().regex(/^[0-9]{16,20}$/);
const inputSchema = z.object({ guildId: snowflake, discordId: snowflake });

export async function loadCommunityProfile(input: {
  guildId: string;
  discordId: string;
}): Promise<CommunityProfileResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" };
  const { guildId, discordId } = parsed.data;

  // Communauté et membre : la même réponse pour un serveur inconnu et pour un
  // non-membre, afin de ne rien révéler d'autre que « pas d'accès ».
  const community = await prisma.community.findFirst({
    where: { discordGuildId: guildId, status: "ACTIVE" },
    select: { id: true, name: true, towerLevelsPerFloor: true },
  });
  if (!community) return { status: "NOT_MEMBER" };

  const user = await prisma.user.findUnique({
    where: { discordId },
    select: {
      id: true,
      discordName: true,
      bannerUrl: true,
      color: true,
      userTags: { select: { tag: { select: { name: true } } }, take: 6 },
    },
  });
  if (!user) return { status: "NOT_MEMBER" };

  const membership = await prisma.membership.findUnique({
    where: { communityId_userId: { communityId: community.id, userId: user.id } },
    select: { status: true },
  });
  if (membership?.status !== "ACTIVE") return { status: "NOT_MEMBER" };

  const [stats, badges, games, teamMemberships] = await Promise.all([
    getMemberStats(user.id, community.id),
    prisma.userBadge.count({ where: { communityId: community.id, userId: user.id } }),
    prisma.userGame.count({ where: { userId: user.id } }),
    prisma.communityTeamMember.findMany({
      where: { communityId: community.id, userId: user.id },
      take: 5,
      select: {
        team: {
          select: {
            name: true,
            createdById: true,
            captainId: true,
            maxMembers: true,
            game: { select: { name: true } },
            _count: { select: { members: true } },
          },
        },
      },
    }),
  ]);

  let visuals: CommunityProfileView["visuals"] = null;
  if (process.env.DISCORD_PROFILE_VISUALS_ENABLED === "true") {
    const bannerUrl = user.bannerUrl?.trim() ?? "";
    let safeBannerUrl: string | null = null;
    try {
      const parsedBanner = new URL(bannerUrl);
      if (parsedBanner.protocol === "https:" && !findBannerUrlProblem(parsedBanner.toString())) {
        safeBannerUrl = parsedBanner.toString();
      }
    } catch {
      // Une ancienne valeur invalide reste masquée dans Discord.
    }
    // Même règle que le site : image fixe sous le niveau requis, et aucune bannière si le profil est masqué.
    if (safeBannerUrl && isBannerAnimationLevelEnabled()) {
      const hidden = isProfileVisibilityEnabled() && (await getProfileVisibility(user.id)) === "HIDDEN";
      safeBannerUrl = hidden ? null : bannerUrlForDiscord({ userId: user.id, communityId: community.id, bannerUrl: safeBannerUrl, xpLifetime: stats.xpLifetime });
    }
    const presentation = await loadProfilePresentation(user.id, user.id);
    visuals = {
      bannerUrl: safeBannerUrl,
      color: /^#[0-9a-f]{6}$/i.test(user.color ?? "") ? user.color : null,
      tags: user.userTags.map(({ tag }) => tag.name.replace(/[\r\n`*_~|]/g, "").trim()).filter(Boolean).slice(0, 5),
      presentation,
    };
  }

  const progress = getTowerProgress(stats.xpLifetime, community.towerLevelsPerFloor ?? 10);
  const rank = rankForLevel(progress.level);

  let floorsWon: string | null = null;
  if (process.env.TOWER_CHALLENGES_ENABLED === "true") {
    const tower = await getTowerPersonalProgress({
      viewerId: user.id,
      memberId: user.id,
      communityId: community.id,
    });
    floorsWon = tower.status === "PROGRESS" ? tower.floorsClimbed : null;
  }

  return {
    status: "PROFILE",
    profile: {
      communityName: community.name,
      displayName: user.discordName,
      level: progress.level,
      levelTitle: titleForLevel(progress.level),
      rankName: rank.name,
      floor: progress.floor,
      xpTotal: stats.xpTotal,
      xpLifetime: stats.xpLifetime,
      xpToNextFloor: progress.xpToNextFloor,
      floorsWon,
      badges,
      games,
      visuals,
      teams: teamMemberships.map((entry) => ({
        name: entry.team.name,
        game: entry.team.game?.name ?? "Multi-jeux",
        // Même règle que `/equipes` : `captainId`, à défaut le créateur (#370).
        captain: (entry.team.captainId ?? entry.team.createdById) === user.id,
        members: entry.team._count.members,
        maxMembers: entry.team.maxMembers,
      })),
    },
  };
}
