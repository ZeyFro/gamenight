/**
 * Espaces Discord des équipes — planificateur centralisé, **sans création réelle**.
 *
 * Décision du 18/11/2026 (option A) : chaque équipe admissible obtient **deux
 * salons privés permanents** — un salon textuel et un salon vocal — et un rôle
 * d'accès sans permission. Les deux salons vivent aussi longtemps que l'équipe :
 * jamais de vocal éphémère, jamais de recréation à la demande.
 *
 * Règle d'or de l'archivage : on ne cible **jamais** un identifiant d'équipe.
 * Une action sur un salon n'est planifiée que si son identifiant Discord a été
 * vérifié — via le lien persisté (`managedSpaces`) ou via le nom exact dérivé
 * de l'identifiant d'équipe. Sinon le plan est refusé (`unmanaged`) : aucune
 * ressource n'est touchée au hasard, et un salon historique n'est jamais modifié.
 *
 * Les ressources d'une autre équipe ne peuvent pas être ciblées : le lien est
 * indexé par `teamId`. Depuis le 04/12/2026 les NOUVEAUX salons portent le nom de
 * l'équipe seul (texte `projet-melah`, vocal `🔊 Projet Melah`, suffixe `-2` / ` 2`
 * seulement en cas de doublon) : un nom n'identifie donc plus une équipe, et seul le
 * lien persisté (`managedSpaces`) désigne un salon. Les salons historiques, dont le
 * nom contenait l'identifiant de l'équipe, restent retrouvés par ce nom d'origine
 * (`legacySpaceChannelName`) et ne sont jamais renommés.
 */
export const SPACE_KEY_PREFIX = "gn-team-";
/**
 * Quota produit par défaut (espaces ACTIFS : ni archivés ni supprimés). 20 équipes = 40 salons (texte + vocal),
 * soit 8 % des 500 salons d'un serveur Discord : très en dessous de l'alerte à 80 % (400 salons). Le plafond
 * dur ci-dessous (200 équipes = 400 salons) reste exactement à ce seuil d'alerte, donc 20 est sûr ; en dernier
 * recours le garde-fou « capacity » refuse toute création qui ferait dépasser 500 salons sur le serveur.
 */
export const DEFAULT_MAX_SPACES_PER_COMMUNITY = 20;
/** Plafond dur de sécurité du quota produit (jamais la limite Discord elle-même). */
export const MAX_SPACES_PER_COMMUNITY_LIMIT = 200;
export const MAX_MEMBERS_PER_SPACE = 50;
/** Bits Discord (2^position). Les autorisations sont cumulées sans jamais inclure d'administration. */
const permissionBit = (position: number): string => (2 ** position).toString();
const allow = (...bits: string[]): string => bits.reduce((total, bit) => total + Number(bit), 0).toString();

/** Voir le salon — le seul bit refusé à @everyone : les deux salons restent invisibles au public. */
export const VIEW_CHANNEL = permissionBit(10);
export const SEND_MESSAGES = permissionBit(11);
export const READ_MESSAGE_HISTORY = permissionBit(16);
export const CONNECT = permissionBit(20);
export const SPEAK = permissionBit(21);
/** Salon textuel : voir, envoyer, lire l'historique. Rien d'autre. */
export const TEXT_CHANNEL_ALLOW = allow(VIEW_CHANNEL, SEND_MESSAGES, READ_MESSAGE_HISTORY);
/** Salon vocal : voir, se connecter, parler. Rien d'autre (pas de priorité, pas de mute). */
export const VOICE_CHANNEL_ALLOW = allow(VIEW_CHANNEL, CONNECT, SPEAK);
export const CHANNEL_TYPE_TEXT = 0;
export const CHANNEL_TYPE_VOICE = 2;
/** Type Discord d'une catégorie de salons (GUILD_CATEGORY). */
export const CHANNEL_TYPE_CATEGORY = 4;
/**
 * Limites Discord officielles par serveur (documentation Discord) : 500 salons
 * toutes catégories confondues (erreur 30013) et 250 rôles (erreur 30005),
 * 50 salons par catégorie. Ce ne sont pas des réglages produit : la limite du
 * planificateur `DEFAULT_MAX_SPACES_PER_COMMUNITY` reste bien plus basse.
 */
export const GUILD_CHANNEL_LIMIT = 500;
export const GUILD_ROLE_LIMIT = 250;
/** Seuil d'alerte : au-delà de 80 % des limites du serveur, le plan est signalé. */
export const CAPACITY_WARNING_RATIO = 0.8;
const MAX_CHANNEL_NAME = 100;
const MAX_ROLE_NAME = 100;
const snowflake = /^[0-9]{16,20}$/;

export type SpaceIneligibleReason =
  | "invalid_name"
  | "invalid_members"
  | "invalid_captain"
  | "quota"
  | "capacity"
  | "team_disabled"
  | "unmanaged";

export interface GuildChannelSummary {
  id: string;
  name: string;
  type: number;
  parentId?: string | null;
  /** Identifiants des membres ayant une surcharge de permission NOMINATIVE sur ce salon (type 1) ; déjà fournis par la liste des salons. */
  memberOverwriteIds?: string[];
}

export interface GuildRoleSummaryLite {
  id: string;
  name: string;
  permissions?: string;
  managed?: boolean;
}

/** Lien persisté équipe → ressources Discord (une ligne `DiscordTeamSpace`). */
export interface ManagedSpaceLink {
  teamId: string;
  /** Salon textuel privé permanent. */
  channelId: string;
  /** Salon vocal privé permanent (absent pour un lien créé avant l'option A). */
  voiceChannelId?: string | null;
  /** Legacy : null pour tout espace créé sans rôle d'équipe. */
  roleId?: string | null;
  archived?: boolean;
  /** Suppression réelle faite : l'espace ne compte plus dans le quota. */
  deletedAt?: Date | null;
}

/** Un espace archivé ou supprimé ne compte plus dans le quota produit (les salons supprimés n'existent plus, les archivés sont inactifs). */
export function countsTowardQuota(link: Pick<ManagedSpaceLink, "archived" | "deletedAt">): boolean {
  return link.archived !== true && !link.deletedAt;
}

/** Nombre d'espaces ACTIFS parmi des liens (pure). */
export function countActiveSpaces(links: ReadonlyArray<Pick<ManagedSpaceLink, "archived" | "deletedAt">>): number {
  return links.filter(countsTowardQuota).length;
}

export interface TeamSpaceMember {
  userId: string;
  discordId: string;
}

export interface TeamSpaceInput {
  team: {
    id: string;
    name: string;
    communityId: string;
    active?: boolean;
    createdById: string;
    /** Capitaine configuré (#370) ; `null` = pas de passation, le créateur reste capitaine. */
    captainId?: string | null;
    /** Membres ACTIFS, du plus ancien au plus récent (`joinedAt`, `userId`). */
    members: TeamSpaceMember[];
  };
  existing: { channels: GuildChannelSummary[]; roles: GuildRoleSummaryLite[] };
  managedSpaces?: ManagedSpaceLink[];
  /** L'équipe était archivée : la réactivation renomme les salons vérifiés. */
  previousArchived?: boolean;
  /** Membres connus avant ce plan : sert à calculer les départs. */
  previousMemberDiscordIds?: string[];
  /**
   * Catégorie Discord d'accueil des NOUVEAUX salons, déjà validée par l'appelant
   * (format snowflake ET présente sur le serveur). Absente = salons sans catégorie.
   */
  categoryId?: string | null;
  limits?: {
    maxSpacesPerCommunity?: number;
    guildChannelLimit?: number;
    guildRoleLimit?: number;
    capacityWarningRatio?: number;
  };
}

export interface OverwritePlan {
  /** `member` cible un identifiant Discord de membre, jamais un rôle d'équipe. */
  target: "everyone" | "member" | "team-role";
  userId?: string;
  allow?: string;
  deny?: string;
}

type ChannelType = typeof CHANNEL_TYPE_TEXT | typeof CHANNEL_TYPE_VOICE;

export type TeamSpaceStep =
  | {
      kind: "channel";
      action: "create" | "reuse" | "archive" | "restore";
      /** 0 = salon textuel, 2 = salon vocal : les deux sont permanents. */
      channelType: ChannelType;
      key: string;
      name: string;
      targetId?: string;
    }
  | {
      kind: "members";
      action: "sync";
      members: string[];
      captainDiscordId: string | null;
      /** Membres ayant quitté : leurs permissions doivent être retirées côté salon. */
      departed: string[];
    };

export type TeamSpacePlan =
  | { status: "ineligible"; reason: SpaceIneligibleReason }
  | {
      status: "planned";
      spaceKey: string;
      roleName: string;
      channelName: string;
      voiceChannelName: string;
      /** Catégorie des salons à CRÉER (jamais appliquée à un salon existant). */
      categoryId: string | null;
      rolePermissions: "0";
      /** @everyone sans VIEW_CHANNEL ; rôle d'équipe autorisé à voir/envoyer/lire (texte). */
      textOverwrites: OverwritePlan[];
      /** @everyone sans VIEW_CHANNEL ; rôle d'équipe autorisé à voir/rejoindre/parler (vocal). */
      voiceOverwrites: OverwritePlan[];
      steps: TeamSpaceStep[];
      archived: boolean;
      /** Capacité du serveur proche d'une limite Discord : à signaler au staff. */
      capacityWarning: boolean;
      captainDiscordId: string | null;
    };

export function sanitizeChannelName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr-FR")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_CHANNEL_NAME);
}

export function sanitizeRoleName(name: string): string {
  return name.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_ROLE_NAME);
}

export function spaceKey(teamId: string): string {
  return `${SPACE_KEY_PREFIX}${teamId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48)}`;
}

/** Repli sûr quand le nom d'équipe ne laisse rien après nettoyage (emoji seul, symboles…). */
export const FALLBACK_TEXT_CHANNEL_NAME = "equipe";
export const FALLBACK_VOICE_BASE_NAME = "Équipe";
export const VOICE_CHANNEL_PREFIX = "🔊 ";
export const ARCHIVE_PREFIX = "archive-";

/** Troncature par points de code : ne coupe jamais un emoji en deux. */
function truncateCodePoints(value: string, max: number): string {
  return Array.from(value).slice(0, Math.max(0, max)).join("");
}

function textSlug(teamName: string): string {
  return sanitizeChannelName(teamName) || FALLBACK_TEXT_CHANNEL_NAME;
}

function voiceBase(teamName: string): string {
  const cleaned = teamName.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return cleaned || FALLBACK_VOICE_BASE_NAME;
}

export interface TeamSpaceNames {
  channelName: string;
  voiceChannelName: string;
  /** 1 = nom sans suffixe ; n >= 2 = doublon, suffixe « -n » (texte) et « n » (vocal). */
  suffix: number;
}

function composeNames(teamName: string, suffix: number): TeamSpaceNames {
  const textSuffix = suffix > 1 ? `-${suffix}` : "";
  const voiceSuffix = suffix > 1 ? ` ${suffix}` : "";
  const slug = truncateCodePoints(textSlug(teamName), MAX_CHANNEL_NAME - textSuffix.length).replace(/-+$/g, "");
  const voiceRoom = MAX_CHANNEL_NAME - Array.from(VOICE_CHANNEL_PREFIX).length - Array.from(voiceSuffix).length;
  const voice = truncateCodePoints(voiceBase(teamName), voiceRoom).trim();
  return {
    channelName: `${slug || FALLBACK_TEXT_CHANNEL_NAME}${textSuffix}`,
    voiceChannelName: `${VOICE_CHANNEL_PREFIX}${voice || FALLBACK_VOICE_BASE_NAME}${voiceSuffix}`,
    suffix,
  };
}

/**
 * Noms des salons d'une équipe, d'après son nom SEUL (fonction pure). Le salon
 * textuel est le slug Discord du nom (minuscules, accents retirés, espaces en
 * tirets, caractères non autorisés retirés, 100 caractères au plus) ; le vocal est
 * le nom tel quel préfixé de « 🔊 ». Premier nom libre sans suffixe ; en cas de
 * doublon avec `takenTextNames` (salons textuels d'espaces d'équipe déjà présents),
 * suffixe « -2 », « -3 »… au texte et le MÊME numéro au vocal (« 🔊 Projet Melah 2 »),
 * pour que les deux salons d'une équipe restent appariés à l'œil.
 */
export function computeTeamSpaceNames(teamName: string, takenTextNames: Iterable<string> = []): TeamSpaceNames {
  const taken = new Set(takenTextNames);
  for (let suffix = 1; suffix < 1000; suffix += 1) {
    const names = composeNames(teamName, suffix);
    if (!taken.has(names.channelName)) return names;
  }
  return composeNames(teamName, 1000);
}

/** Nom du salon textuel d'une équipe sans doublon (premier nom libre). */
export function spaceChannelName(team: { name: string }): string {
  return composeNames(team.name, 1).channelName;
}

/** Nom du salon vocal d'une équipe sans doublon : « 🔊 » + nom d'équipe. */
export function spaceVoiceChannelName(team: { name: string }): string {
  return composeNames(team.name, 1).voiceChannelName;
}

export function stripArchivePrefix(name: string): string {
  return name.startsWith(ARCHIVE_PREFIX) ? name.slice(ARCHIVE_PREFIX.length) : name;
}

/** Nom d'un salon archivé : le préfixe est ajouté une seule fois. */
export function archivedChannelName(name: string): string {
  return truncateCodePoints(`${ARCHIVE_PREFIX}${stripArchivePrefix(name)}`, MAX_CHANNEL_NAME);
}

/**
 * Anciens noms (avant le 04/12/2026) : le nom contenait l'identifiant de l'équipe.
 * Servent UNIQUEMENT à retrouver un salon historique non lié ; aucun salon n'est créé
 * ni renommé avec eux.
 */
function legacyTeamSlug(team: { id: string; name: string }): string {
  const slug = sanitizeChannelName(team.name) || "espace";
  const safeId = team.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24).toLowerCase();
  return `${slug}-${safeId}`.slice(0, 90).replace(/-+$/g, "");
}
export function legacySpaceChannelName(team: { id: string; name: string }): string {
  return legacyTeamSlug(team).slice(0, MAX_CHANNEL_NAME);
}
export function legacySpaceVoiceChannelName(team: { id: string; name: string }): string {
  return `vocal-${legacyTeamSlug(team)}`.slice(0, MAX_CHANNEL_NAME).replace(/-+$/g, "");
}

/**
 * Capitaine = `captainId ?? createdById` s'il est membre actif ; sinon le plus
 * ancien membre actif (`members` est trié par ancienneté) — même règle que
 * `setCommunityTeamRecruitment` (community-teams.ts, #370). `createdById` n'est
 * jamais réécrit.
 */
export function spaceCaptain(team: TeamSpaceInput["team"]): TeamSpaceMember | null {
  const configured = team.captainId ?? team.createdById;
  return team.members.find((member) => member.userId === configured) ?? team.members[0] ?? null;
}

function verifiedLink(input: TeamSpaceInput): ManagedSpaceLink | null {
  return input.managedSpaces?.find((link) => link.teamId === input.team.id) ?? null;
}

/**
 * Identifiant de salon textuel vérifié : uniquement le lien persisté de CETTE
 * équipe, ou un salon historique dont le nom est l'ancien nom exact (avec identifiant).
 * Une ressemblance de nom ne suffit jamais.
 */
export function resolveSpaceChannelId(input: TeamSpaceInput): string | null {
  const link = verifiedLink(input);
  if (link) {
    const channel = input.existing.channels.find((candidate) => candidate.id === link.channelId);
    return channel ? channel.id : null;
  }
  const expected = legacySpaceChannelName(input.team);
  const exact = input.existing.channels.filter((candidate) => candidate.name === expected);
  return exact.length === 1 ? exact[0].id : null;
}

/** Identifiant de salon vocal vérifié, avec la même règle stricte que le textuel. */
export function resolveSpaceVoiceChannelId(input: TeamSpaceInput): string | null {
  const link = verifiedLink(input);
  if (link?.voiceChannelId) {
    const channel = input.existing.channels.find((candidate) => candidate.id === link.voiceChannelId);
    return channel ? channel.id : null;
  }
  if (link) return null;
  const expected = legacySpaceVoiceChannelName(input.team);
  const exact = input.existing.channels.filter(
    (candidate) => candidate.name === expected && candidate.type === CHANNEL_TYPE_VOICE
  );
  return exact.length === 1 ? exact[0].id : null;
}

/** Quota produit par communauté (`DISCORD_TEAM_SPACES_MAX_PER_COMMUNITY`, défaut 20). */
export function teamSpaceLimit(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.DISCORD_TEAM_SPACES_MAX_PER_COMMUNITY;
  const parsed = raw === undefined ? Number.NaN : Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_MAX_SPACES_PER_COMMUNITY;
  return Math.min(parsed, MAX_SPACES_PER_COMMUNITY_LIMIT);
}

function capacityUsage(used: number, limit: number): number {
  return limit <= 0 ? 1 : used / limit;
}

/** Noms des salons textuels des AUTRES espaces d'équipe (et de la catégorie), pour détecter un doublon. */
function takenTextNames(input: TeamSpaceInput): string[] {
  const others = (input.managedSpaces ?? []).filter((link) => link.teamId !== input.team.id && !link.deletedAt);
  const byId = new Map(input.existing.channels.map((channel) => [channel.id, channel] as const));
  const names = others
    .map((link) => byId.get(link.channelId))
    .filter((channel): channel is GuildChannelSummary => Boolean(channel))
    .map((channel) => stripArchivePrefix(channel.name));
  if (input.categoryId) {
    for (const channel of input.existing.channels) {
      if (channel.type === CHANNEL_TYPE_TEXT && channel.parentId === input.categoryId) names.push(stripArchivePrefix(channel.name));
    }
  }
  return names;
}

/**
 * Noms portés par les étapes. Un salon DÉJÀ vérifié garde son nom actuel (sans le préfixe
 * d'archivage) : un rejeu ou une reprise ne renomme jamais un espace existant et ne crée
 * pas de doublon. Un salon à créer prend le premier nom libre ; si le texte existe déjà
 * et que seul le vocal manque, le vocal reprend le numéro de suffixe du texte.
 */
function resolveStepNames(
  input: TeamSpaceInput,
  channelId: string | null,
  voiceChannelId: string | null
): { channelName: string; voiceChannelName: string } {
  const byId = new Map(input.existing.channels.map((channel) => [channel.id, channel] as const));
  const currentText = channelId ? byId.get(channelId)?.name : undefined;
  const currentVoice = voiceChannelId ? byId.get(voiceChannelId)?.name : undefined;
  const fresh = computeTeamSpaceNames(input.team.name, takenTextNames(input));
  if (currentText !== undefined && currentVoice !== undefined) {
    return { channelName: stripArchivePrefix(currentText), voiceChannelName: stripArchivePrefix(currentVoice) };
  }
  if (currentText !== undefined) {
    const text = stripArchivePrefix(currentText);
    const suffix = Array.from({ length: 50 }, (_, i) => i + 1).find((n) => composeNames(input.team.name, n).channelName === text) ?? 1;
    return { channelName: text, voiceChannelName: composeNames(input.team.name, suffix).voiceChannelName };
  }
  return {
    channelName: fresh.channelName,
    voiceChannelName: currentVoice !== undefined ? stripArchivePrefix(currentVoice) : fresh.voiceChannelName,
  };
}

export function planTeamSpace(input: TeamSpaceInput): TeamSpacePlan {
  const { team } = input;
  if (team.active === false) return { status: "ineligible", reason: "team_disabled" };

  const roleName = sanitizeRoleName(`GN · ${team.name}`);
  if (roleName.length < 3) return { status: "ineligible", reason: "invalid_name" };

  const members = [...new Set(team.members.map((member) => member.discordId))];
  if (members.some((id) => !snowflake.test(id)) || members.length > MAX_MEMBERS_PER_SPACE) {
    return { status: "ineligible", reason: "invalid_members" };
  }
  const captain = spaceCaptain(team);
  if (captain && !snowflake.test(captain.discordId)) return { status: "ineligible", reason: "invalid_captain" };

  const link = verifiedLink(input);
  const channelId = resolveSpaceChannelId(input);
  const voiceChannelId = resolveSpaceVoiceChannelId(input);
  const maxSpaces = input.limits?.maxSpacesPerCommunity ?? teamSpaceLimit();
  if (!link && !channelId && countActiveSpaces(input.managedSpaces ?? []) >= maxSpaces) {
    return { status: "ineligible", reason: "quota" };
  }

  const { channelName, voiceChannelName } = resolveStepNames(input, channelId, voiceChannelId);
  const archived = members.length === 0;
  // Archivage impossible sans identifiant vérifié : on refuse au lieu de deviner.
  if (archived && !channelId) return { status: "ineligible", reason: "unmanaged" };

  // Capacité Discord : deux salons par équipe (texte + vocal). Aucun rôle
  // d'équipe n'est créé, donc la limite de 250 rôles ne s'applique plus ici.
  // Un archivage ne crée rien (renommage seul) : aucune capacité consommée.
  const channelsToCreate = archived ? 0 : (channelId ? 0 : 1) + (voiceChannelId ? 0 : 1);
  const channelLimit = input.limits?.guildChannelLimit ?? GUILD_CHANNEL_LIMIT;
  if (input.existing.channels.length + channelsToCreate > channelLimit) {
    return { status: "ineligible", reason: "capacity" };
  }
  const warningRatio = input.limits?.capacityWarningRatio ?? CAPACITY_WARNING_RATIO;
  const capacityWarning = capacityUsage(input.existing.channels.length + channelsToCreate, channelLimit) >= warningRatio;

  const channelAction = (verifiedId: string | null): "create" | "reuse" | "restore" =>
    verifiedId ? (input.previousArchived ? "restore" : "reuse") : "create";
  const memberOverwrites = (allow: string): OverwritePlan[] => [
    { target: "everyone", deny: VIEW_CHANNEL },
    ...members.map((userId): OverwritePlan => ({ target: "member", userId, allow })),
  ];

  const textStep: TeamSpaceStep = archived
    ? { kind: "channel", action: "archive", channelType: CHANNEL_TYPE_TEXT, key: spaceKey(team.id), name: channelName, targetId: channelId! }
    : channelId
      ? {
          kind: "channel",
          action: channelAction(channelId),
          channelType: CHANNEL_TYPE_TEXT,
          key: spaceKey(team.id),
          name: channelName,
          targetId: channelId,
        }
      : { kind: "channel", action: "create", channelType: CHANNEL_TYPE_TEXT, key: spaceKey(team.id), name: channelName };

  // Vocal : archive/restaure seulement s'il est vérifié — un vocal supprimé à la
  // main n'est jamais recréé ici (la réconciliation le signale).
  const voiceStep: TeamSpaceStep | null = archived
    ? voiceChannelId
      ? {
          kind: "channel",
          action: "archive",
          channelType: CHANNEL_TYPE_VOICE,
          key: `${spaceKey(team.id)}-voice`,
          name: voiceChannelName,
          targetId: voiceChannelId,
        }
      : null
    : voiceChannelId
      ? {
          kind: "channel",
          action: channelAction(voiceChannelId),
          channelType: CHANNEL_TYPE_VOICE,
          key: `${spaceKey(team.id)}-voice`,
          name: voiceChannelName,
          targetId: voiceChannelId,
        }
      : {
          kind: "channel",
          action: "create",
          channelType: CHANNEL_TYPE_VOICE,
          key: `${spaceKey(team.id)}-voice`,
          name: voiceChannelName,
        };

  const steps: TeamSpaceStep[] = [
    textStep,
    ...(voiceStep ? [voiceStep] : []),
    {
      kind: "members",
      action: "sync",
      members,
      captainDiscordId: captain?.discordId ?? null,
      // Départs = membres connus avant, absents maintenant : ce sont eux dont les
      // permissions de salon doivent être retirées (aucune autre équipe touchée).
      departed: [...new Set(input.previousMemberDiscordIds ?? [])].filter((id) => !members.includes(id)),
    },
  ];

  return {
    status: "planned",
    spaceKey: spaceKey(team.id),
    roleName,
    channelName,
    voiceChannelName,
    categoryId: input.categoryId && snowflake.test(input.categoryId) ? input.categoryId : null,
    rolePermissions: "0",
    // Les deux salons sont privés : @everyone n'y voit rien. Chaque membre
    // reçoit directement les permissions d'usage, sans rôle d'équipe.
    textOverwrites: memberOverwrites(TEXT_CHANNEL_ALLOW),
    voiceOverwrites: memberOverwrites(VOICE_CHANNEL_ALLOW),
    steps,
    archived,
    capacityWarning,
    captainDiscordId: captain?.discordId ?? null,
  };
}

export interface TeamSpaceClient {
  /** Legacy optionnel, jamais appelé par le plan sans rôle d'équipe. */
  createRole?(input: { name: string; permissions: "0"; mentionable: false; hoist: false }): Promise<{ id: string }>;
  createChannel(input: {
    name: string;
    type: ChannelType;
    overwrites: OverwritePlan[];
    reason: string;
    /** Catégorie d'accueil (salons créés seulement) ; absent = sans catégorie. */
    parentId?: string;
  }): Promise<{ id: string }>;
  editChannel?(input: { id: string; name: string; reason: string }): Promise<unknown>;
  setMemberPermission?(input: { channelId: string; userId: string; allow: string; action: "allow" | "remove" }): Promise<unknown>;
}

export type TeamSpaceApplyResult = {
  status: "disabled" | "applied" | "partial" | "ineligible";
  steps: Array<{ key: string; kind: TeamSpaceStep["kind"]; status: "ok" | "skipped" | "failed"; detail?: string }>;
  /** Legacy : toujours absent pour un espace sans rôle d'équipe. */
  roleId?: string;
  /** Identifiants réellement obtenus/créés — à persister par l'appelant. */
  channelId?: string;
  voiceChannelId?: string;
  /** Vrai si le salon textuel a été créé par cette application du plan (étape « create » réussie). */
  channelCreated?: boolean;
};

/**
 * Catégorie Discord d'accueil des nouveaux salons d'équipe (« LE HALL DES ÉQUIPES »),
 * `DISCORD_TEAM_SPACES_CATEGORY_ID` : identifiant non secret, format snowflake comme les
 * autres identifiants de salon. Absent ou invalide = `null` (salons sans catégorie).
 */
export function teamSpaceCategoryId(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env.DISCORD_TEAM_SPACES_CATEGORY_ID?.trim() ?? "";
  return snowflake.test(raw) ? raw : null;
}

export function teamSpacesEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.DISCORD_TEAM_SPACES_ENABLED === "true";
}

export async function applyTeamSpacePlan(
  plan: TeamSpacePlan,
  client: TeamSpaceClient,
  env: NodeJS.ProcessEnv = process.env
): Promise<TeamSpaceApplyResult> {
  if (plan.status !== "planned") return { status: "ineligible", steps: [] };
  if (!teamSpacesEnabled(env)) return { status: "disabled", steps: [] };

  const steps: TeamSpaceApplyResult["steps"] = [];
  let textFailed = false;
  let voiceFailed = false;
  let channelId: string | undefined;
  let voiceChannelId: string | undefined;
  let channelCreated = false;

  for (const step of plan.steps) {
    // Les membres sont traités après la boucle (le rôle doit exister).
    if (step.kind === "members") continue;
    // Le vocal n'est jamais créé sans son salon textuel : un espace à moitié
    // créé serait plus difficile à reprendre qu'un simple rejeu.
    if (step.channelType === CHANNEL_TYPE_VOICE && textFailed) {
      steps.push({ key: step.key, kind: step.kind, status: "skipped", detail: "text_failed" });
      continue;
    }
    if (step.action === "reuse") {
      if (step.channelType === CHANNEL_TYPE_VOICE) voiceChannelId = step.targetId;
      else channelId = step.targetId;
      steps.push({ key: step.key, kind: step.kind, status: "ok", detail: "existing" });
      continue;
    }
    // Toute modification d'un salon existant exige un identifiant vérifié.
    if ((step.action === "archive" || step.action === "restore") && !step.targetId) {
      steps.push({ key: step.key, kind: step.kind, status: "failed", detail: "unverified_target" });
      if (step.channelType === CHANNEL_TYPE_VOICE) voiceFailed = true;
      else textFailed = true;
      continue;
    }
    try {
      if (step.action === "archive") {
        if (!client.editChannel) throw new Error("editChannel indisponible");
        await client.editChannel({ id: step.targetId!, name: archivedChannelName(step.name), reason: "gn-team-archive" });
      } else if (step.action === "restore") {
        if (!client.editChannel) throw new Error("editChannel indisponible");
        await client.editChannel({ id: step.targetId!, name: step.name, reason: "gn-team-restore" });
      } else {
        const created = await client.createChannel({
          name: step.name,
          type: step.channelType,
          overwrites: step.channelType === CHANNEL_TYPE_VOICE ? plan.voiceOverwrites : plan.textOverwrites,
          reason: "gn-team-space",
          ...(plan.categoryId ? { parentId: plan.categoryId } : {}),
        });
        if (step.channelType === CHANNEL_TYPE_VOICE) voiceChannelId = created.id;
        else { channelId = created.id; channelCreated = true; }
      }
      steps.push({ key: step.key, kind: step.kind, status: "ok" });
    } catch (error) {
      if (step.channelType === CHANNEL_TYPE_VOICE) voiceFailed = true;
      else textFailed = true;
      steps.push({ key: step.key, kind: step.kind, status: "failed", detail: error instanceof Error ? error.message : "unknown" });
    }
  }

  const memberStep = plan.steps.find((step) => step.kind === "members");
  if (memberStep && memberStep.kind === "members") {
    const spaceReady = Boolean(channelId) && (Boolean(voiceChannelId) || plan.archived);
    if (!spaceReady || textFailed || voiceFailed || !client.setMemberPermission) {
      steps.push({ key: plan.spaceKey, kind: "members", status: "skipped" });
    } else {
      let memberFailed = false;
      const channels: Array<{ id: string; allow: string }> = [];
      if (channelId) channels.push({ id: channelId, allow: TEXT_CHANNEL_ALLOW });
      if (voiceChannelId) channels.push({ id: voiceChannelId, allow: VOICE_CHANNEL_ALLOW });
      for (const userId of memberStep.members) {
        for (const channel of channels) {
          try {
            await client.setMemberPermission({ channelId: channel.id, userId, allow: channel.allow, action: "allow" });
          } catch {
            // Arrêt au premier échec : le rejeu reprend sans confirmer un accès partiel.
            memberFailed = true;
            break;
          }
        }
        if (memberFailed) break;
      }
      for (const userId of memberStep.departed) {
        for (const channel of channels) {
          try {
            await client.setMemberPermission({ channelId: channel.id, userId, allow: channel.allow, action: "remove" });
          } catch {
            memberFailed = true;
          }
        }
      }
      steps.push({ key: plan.spaceKey, kind: "members", status: memberFailed ? "failed" : "ok" });
    }
  }

  const failed = steps.some((step) => step.status === "failed");
  return { status: failed ? "partial" : "applied", steps, channelId, voiceChannelId, channelCreated };
}
