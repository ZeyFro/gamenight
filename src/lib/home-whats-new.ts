import { plural } from "@/lib/plural";
import { getScopedPrisma } from "@/lib/community-scoped-client";
import { getProjectsCommunityId } from "@/lib/projects";
import { projectOrganizerEnabled } from "@/lib/projects-rules";
import { getPlayerClassifiedCommunityId } from "@/lib/player-classifieds";
import { isProfileVisibilityEnabled, profileVisibilityWhere } from "@/lib/profile-visibility";
import { getCommunityTeamsCommunityId } from "@/lib/community-teams";
import { wallClockToInstant } from "@/lib/wallclock";

/**
 * Bloc d'accueil « Ça bouge sur The Tower » (retour Maxime du 16/12, point 3) : mélange des
 * nouveautés PUBLIQUES récentes, tous types confondus, lecture seule — AUCUN ping Discord n'est
 * déclenché par ces requêtes (aucun appel à discord-rest.ts ici).
 *
 * Types couverts, parce qu'un mécanisme existant les porte déjà :
 * - « soirée » : Session.visibility = PUBLIC (découvrable par toute la communauté, cf. schema.prisma).
 * - « projet » : Project OPEN (un Project n'a pas de visibilité par ligne ; il est déjà visible à
 *   tout membre actif de la communauté via `listProjects`, donc « public » au sens de ce bloc).
 * - « joueur » : PlayerClassified (la « recherche de joueurs » existante, `/joueurs`), avec le
 *   même filtre de confidentialité de profil que `listPlayerClassifieds`.
 * - « equipe » : CommunityTeam.isRecruiting = true (les « équipes qui recrutent » existantes,
 *   `/equipes`) ; la date retenue est `updatedAt`, qui change avec la bascule du recrutement
 *   (mise à jour automatique Prisma), donc plus proche de « vient de se mettre à recruter » que
 *   `createdAt`.
 *
 * Aucun mécanisme existant ne couvre une « annonce de recherche de joueurs » distincte des fiches
 * PlayerClassified ni un type supplémentaire : le scope s'arrête à ces quatre types, sans nouveau
 * modèle ni migration.
 */
export const WHATS_NEW_LIMIT = 6;

export type WhatsNewItemType = "session" | "project" | "classified" | "team";

export interface WhatsNewItem {
  type: WhatsNewItemType;
  id: string;
  title: string;
  subtitle: string;
  href: string;
  date: Date;
}

async function loadPublicSessions(userId: string): Promise<WhatsNewItem[]> {
  const scopedDb = await getScopedPrisma(userId);
  const rows = await scopedDb.session.findMany({
    where: { visibility: "PUBLIC", status: { in: ["VOTING", "SCHEDULED"] } },
    select: { id: true, name: true, createdAt: true, decidedGame: { select: { name: true } }, _count: { select: { proposals: true } } },
    orderBy: { createdAt: "desc" },
    take: WHATS_NEW_LIMIT,
  });
  return rows.map((row) => ({
    type: "session",
    id: row.id,
    title: row.name?.trim() || "Soirée publique",
    subtitle: row.decidedGame?.name ?? `${row._count.proposals} ${plural(row._count.proposals, "proposition")}`,
    href: `/sessions/${row.id}`,
    date: row.createdAt,
  }));
}

async function loadPublicProjects(userId: string): Promise<WhatsNewItem[]> {
  if (!projectOrganizerEnabled()) return [];
  const communityId = await getProjectsCommunityId(userId);
  if (!communityId) return [];
  const scopedDb = await getScopedPrisma(userId);
  const rows = await scopedDb.project.findMany({
    where: { communityId, status: "OPEN" },
    select: { id: true, name: true, gameName: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: WHATS_NEW_LIMIT,
  });
  return rows.map((row) => ({
    type: "project",
    id: row.id,
    title: row.name,
    subtitle: row.gameName ?? "Projet",
    href: `/projets/${row.id}`,
    date: row.createdAt,
  }));
}

async function loadPlayerClassifieds(userId: string, now: Date): Promise<WhatsNewItem[]> {
  const communityId = await getPlayerClassifiedCommunityId(userId);
  if (!communityId) return [];
  const scopedDb = await getScopedPrisma(userId);
  // Même filtre de confidentialité de profil que `listPlayerClassifieds` (src/lib/player-classifieds.ts) :
  // un profil masqué n'apparaît jamais dans ce bloc, sauf pour son propriétaire.
  const visibility = isProfileVisibilityEnabled()
    ? { OR: [{ id: userId }, profileVisibilityWhere()] }
    : {};
  const rows = await scopedDb.playerClassified.findMany({
    where: {
      communityId,
      expiresAt: { gt: now },
      createdBy: { ...visibility, memberships: { some: { communityId, status: "ACTIVE" } } },
    },
    select: { id: true, createdAt: true, game: { select: { name: true } }, createdBy: { select: { discordName: true } } },
    orderBy: { createdAt: "desc" },
    take: WHATS_NEW_LIMIT,
  });
  return rows.map((row) => ({
    type: "classified",
    id: row.id,
    title: `${row.createdBy.discordName} cherche des joueurs`,
    subtitle: row.game.name,
    href: "/joueurs",
    // Les annonces sont datées en heure murale de Paris ; les autres nouveautés sont des instants réels.
    date: wallClockToInstant(row.createdAt),
  }));
}

async function loadRecruitingTeams(userId: string): Promise<WhatsNewItem[]> {
  const communityId = await getCommunityTeamsCommunityId(userId);
  if (!communityId) return [];
  const scopedDb = await getScopedPrisma(userId);
  const rows = await scopedDb.communityTeam.findMany({
    where: { communityId, isRecruiting: true },
    select: { id: true, name: true, updatedAt: true, game: { select: { name: true } } },
    orderBy: { updatedAt: "desc" },
    take: WHATS_NEW_LIMIT,
  });
  return rows.map((row) => ({
    type: "team",
    id: row.id,
    title: row.name,
    subtitle: row.game?.name ?? "Famille qui recrute",
    href: "/equipes",
    date: row.updatedAt,
  }));
}

/**
 * Un même élément ne doit apparaître qu'une fois : clé = type + identifiant (une soirée = une ligne).
 * Garde la première occurrence ; l'entrée est triée par date décroissante, donc la plus récente.
 */
export function dedupeWhatsNew(items: WhatsNewItem[]): WhatsNewItem[] {
  const seen = new Set<string>();
  const out: WhatsNewItem[] = [];
  for (const item of items) {
    const key = `${item.type}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** Les N nouveautés publiques les plus récentes, tous types confondus, triées par date décroissante. */
export async function listWhatsNew(userId: string, now: Date, limit: number = WHATS_NEW_LIMIT): Promise<WhatsNewItem[]> {
  const [sessions, projects, classifieds, teams] = await Promise.all([
    loadPublicSessions(userId),
    loadPublicProjects(userId),
    loadPlayerClassifieds(userId, now),
    loadRecruitingTeams(userId),
  ]);
  const sorted = [...sessions, ...projects, ...classifieds, ...teams].sort((a, b) => b.date.getTime() - a.date.getTime());
  return dedupeWhatsNew(sorted).slice(0, limit);
}

/** Horodatage le plus récent du bloc (pour la pastille « nouveau » du menu), ou `null` s'il n'y a rien à montrer. */
export async function latestWhatsNewAt(userId: string, now: Date): Promise<Date | null> {
  const items = await listWhatsNew(userId, now, 1);
  return items[0]?.date ?? null;
}
