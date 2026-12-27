import { z } from "zod";
import { botGuildPermissions } from "@/lib/discord-bot-permissions";
import { normalizeRoleKey } from "@/lib/discord-guild-roles";
import { plural } from "@/lib/plural";
import type { GuildRole } from "@/lib/discord-rest";
import { GUILD_ROLE_LIMIT } from "@/lib/discord-team-spaces";
import type { TowerPersonalRank } from "@/lib/tower-ranks";

/**
 * E04 — rang de la Tour et grade GameNight sur Discord. Module PUR (docs/ROLES_DISCORD_E04.md).
 *
 * Deux familles de rôles, un seul rôle de chaque par membre : le RANG place le membre dans la liste (affiché à part,
 * sans couleur), le GRADE colore son pseudo (coloré, pas affiché à part). Les rôles sont créés à la main puis
 * DÉCLARÉS par identifiant : jamais retrouvés par leur nom, jamais créés par GameNight.
 */
export type RoleFamily = "rangs" | "grades";
export type GradeName = "Bronze" | "Argent" | "Or" | "Platine" | "Diamant" | "Légende";

/** Le rang le plus haut du site (« King of the Tower ») porte sur Discord ce nom-ci : « King of the Tower » est le rôle personnel de Maxime. */
export type RankRoleKey = Exclude<TowerPersonalRank, "King of the Tower"> | "Souverain";
export const rankRoleKey = (rank: TowerPersonalRank | null): RankRoleKey | null => (rank === "King of the Tower" ? "Souverain" : rank);
/** Rôle personnel : GameNight ne le pose, ne le retire et n'agit sur lui dans AUCUN cas, même s'il est déclaré par erreur. */
export const isPersonalRole = (name: string): boolean => normalizeRoleKey(name) === "king of the tower";

/** Rôles à créer par Maxime, du plus haut au plus bas. `v6` : couleur du grade sur le site ; `color` : la même, foncée pour rester lisible sur Discord clair. */
export const RANK_ROLE_BLUEPRINT: ReadonlyArray<{ key: RankRoleKey; name: string }> = [
  { key: "Souverain", name: "Tour · Souverain" },
  { key: "Grande Famille", name: "Tour · Grande Famille" },
  { key: "Gardien", name: "Tour · Gardien" },
  { key: "Examinateur", name: "Tour · Examinateur" },
  { key: "Irrégulier", name: "Tour · Irrégulier" },
  { key: "High Ranker", name: "Tour · High Ranker" },
  { key: "Ranker", name: "Tour · Ranker" },
  { key: "Régulier", name: "Tour · Régulier" },
];
export const GRADE_ROLE_BLUEPRINT: ReadonlyArray<{ key: GradeName; name: string; v6: string; color: string }> = [
  { key: "Légende", name: "Grade · Légende", v6: "#b06bff", color: "#ac69fa" },
  { key: "Diamant", name: "Grade · Diamant", v6: "#6fb0ff", color: "#598dcc" },
  { key: "Platine", name: "Grade · Platine", v6: "#4fc9c4", color: "#3c9995" },
  { key: "Or", name: "Grade · Or", v6: "#e8ac2e", color: "#b08323" },
  { key: "Argent", name: "Grade · Argent", v6: "#a9b4cc", color: "#828b9d" },
  { key: "Bronze", name: "Grade · Bronze", v6: "#b5703c", color: "#b5703c" },
];
const BLUEPRINT = { rangs: RANK_ROLE_BLUEPRINT, grades: GRADE_ROLE_BLUEPRINT } as const;
const FAMILIES: readonly RoleFamily[] = ["rangs", "grades"];

export type RankRolesMode = "essai" | "execute" | "rollback";
export const rankRolesEnabled = (env: NodeJS.ProcessEnv = process.env): boolean => env.DISCORD_RANK_ROLES_ENABLED === "true";
/** Tout ce qui n'est pas exactement `execute` ou `rollback` reste un essai : rien n'est écrit sur Discord. */
export function rankRolesMode(env: NodeJS.ProcessEnv = process.env): RankRolesMode {
  if (!rankRolesEnabled(env)) return "essai";
  return env.DISCORD_RANK_ROLES_MODE === "execute" || env.DISCORD_RANK_ROLES_MODE === "rollback" ? env.DISCORD_RANK_ROLES_MODE : "essai";
}

export type RankRolesConfig = {
  /** Rôle déclaré par clé ; `null` = famille non déclarée, laissée de côté. */
  rangs: ReadonlyMap<string, string> | null;
  grades: ReadonlyMap<string, string> | null;
  /** Rôles dont GameNight peut aussi retirer les exemplaires donnés à la main. */
  adopted: ReadonlySet<string>;
};
export type RankRolesConfigResult = { status: "ok"; config: RankRolesConfig } | { status: "missing" } | { status: "invalid"; reason: string };

const roleId = z.string().regex(/^\d{16,20}$/);
const configSchema = z.record(roleId, z.strictObject({
  rangs: z.record(z.string(), roleId).optional(),
  grades: z.record(z.string(), roleId).optional(),
  adoptes: z.array(roleId).max(14).optional(),
}));

/** `JSON.parse` garde en silence la dernière valeur d'une clé répétée : un rôle collé deux fois passerait inaperçu. */
function repeatedKey(raw: string): string | null {
  const open: Array<Set<string>> = [];
  for (const match of raw.matchAll(/"(?:[^"\\]|\\.)*"|[{}]/g)) {
    if (match[0] === "{") open.push(new Set());
    else if (match[0] === "}") open.pop();
    else if (/^\s*:/.test(raw.slice(match.index + match[0].length))) {
      const key = JSON.parse(match[0]) as string;
      const keys = open[open.length - 1];
      if (keys.has(key)) return key;
      keys.add(key);
    }
  }
  return null;
}

/** Correspondance d'UN serveur dans `DISCORD_RANK_ROLES_MAP` (JSON, une entrée par identifiant de serveur). Tout doute = refus. */
export function readRankRolesConfig(guildId: string, env: NodeJS.ProcessEnv = process.env): RankRolesConfigResult {
  const raw = env.DISCORD_RANK_ROLES_MAP;
  if (!raw?.trim()) return { status: "missing" };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { status: "invalid", reason: "DISCORD_RANK_ROLES_MAP n’est pas un JSON valide." };
  }
  const repeated = repeatedKey(raw);
  if (repeated !== null) return { status: "invalid", reason: `« ${repeated} » est écrit deux fois dans DISCORD_RANK_ROLES_MAP. Garde une seule ligne.` };
  const parsed = configSchema.safeParse(json);
  if (!parsed.success) return { status: "invalid", reason: "DISCORD_RANK_ROLES_MAP a une forme inattendue (serveur, « rangs », « grades », « adoptes », identifiants de 16 à 20 chiffres)." };
  const entry = parsed.data[guildId];
  if (!entry || (!entry.rangs && !entry.grades)) return { status: "missing" };
  const families: Record<RoleFamily, Map<string, string> | null> = { rangs: null, grades: null };
  for (const family of FAMILIES) {
    const declared = entry[family];
    if (!declared) continue;
    const keys = BLUEPRINT[family].map((role) => role.key as string);
    const unknown = Object.keys(declared).filter((key) => !keys.includes(key));
    if (unknown.length) return { status: "invalid", reason: `Nom inconnu dans « ${family} » : ${unknown.join(", ")}.` };
    const absent = keys.filter((key) => !declared[key]);
    if (absent.length) return { status: "invalid", reason: `Rôles manquants dans « ${family} » : ${absent.join(", ")}.` };
    families[family] = new Map(Object.entries(declared));
  }
  const ids = FAMILIES.flatMap((family) => [...(families[family]?.values() ?? [])]);
  if (new Set(ids).size !== ids.length) return { status: "invalid", reason: "Un même rôle est déclaré deux fois." };
  const adopted = new Set(entry.adoptes ?? []);
  if ([...adopted].some((id) => !ids.includes(id))) return { status: "invalid", reason: "« adoptes » contient un rôle qui n’est déclaré ni en rang ni en grade." };
  return { status: "ok", config: { ...families, adopted } };
}

export const configuredRoleIds = (config: RankRolesConfig): string[] => FAMILIES.flatMap((family) => [...(config[family]?.values() ?? [])]);

/** Ce que GameNight calcule pour un membre ; `null` = inconnu (Tour éteinte…), la famille n'est alors pas touchée. */
export type MemberStanding = { rang: string | null; grade: string | null };

/** Trace d'un rôle pour un membre (`add_failed` : refus de Discord ; `add_waiting` : limite de débit, reprise prévue), relue dans le journal (`readRankRoleTraces`). */
export type RoleTrace = "add_started" | "added" | "already" | "add_failed" | "add_waiting" | "removed";
/** Posé par GameNight : pose confirmée, ou commencée sans réponse claire de Discord. */
export const isOwned = (trace: RoleTrace | undefined): boolean => trace === "added" || trace === "add_started";

export type MemberPlan = { add: string[]; remove: string[]; foreign: string[] };

/**
 * Plan d'un membre. `standing: null` = membre parti du serveur GameNight ou profil masqué (`hidden`) : les rôles posés par GameNight partent,
 * et aussi les rôles adoptés si le profil est masqué.
 * Un rôle non déclaré n'apparaît JAMAIS dans le plan. Un rôle déclaré mais donné à la main est signalé (`foreign`) et
 * n'est retiré que s'il a été adopté.
 */
export function planMember(input: {
  config: RankRolesConfig;
  standing: MemberStanding | null;
  hidden?: boolean;
  memberRoleIds: readonly string[];
  traces: ReadonlyMap<string, RoleTrace>;
}): MemberPlan {
  const { config, standing, traces } = input;
  const has = new Set(input.memberRoleIds);
  const plan: MemberPlan = { add: [], remove: [], foreign: [] };
  for (const family of FAMILIES) {
    const roles = config[family];
    if (!roles) continue;
    const key = standing && (family === "rangs" ? standing.rang : standing.grade);
    const wanted = key ? roles.get(key) : undefined;
    if (standing && !wanted) continue;
    if (wanted && !has.has(wanted)) plan.add.push(wanted);
    for (const id of roles.values()) {
      if (id === wanted || !has.has(id)) continue;
      if (isOwned(traces.get(id)) || ((standing || input.hidden) && config.adopted.has(id))) plan.remove.push(id);
      else plan.foreign.push(id);
    }
  }
  return plan;
}

/** Retour arrière : exactement les rôles posés par GameNight que le membre porte encore, déclarés aujourd'hui ou non. */
export const planRollback = (memberRoleIds: readonly string[], traces: ReadonlyMap<string, RoleTrace>): string[] =>
  memberRoleIds.filter((id) => isOwned(traces.get(id)));

/** Sans lire Discord : ce membre a-t-il besoin d'un passage, d'après le journal seul ? */
export function needsSync(config: RankRolesConfig, standing: MemberStanding | null, traces: ReadonlyMap<string, RoleTrace>, hidden = false): boolean {
  if (!standing) return configuredRoleIds(config).some((id) => isOwned(traces.get(id)) || (hidden && config.adopted.has(id) && traces.get(id) === "already"));
  return FAMILIES.some((family) => {
    const key = family === "rangs" ? standing.rang : standing.grade;
    const wanted = key ? config[family]?.get(key) : undefined;
    if (!wanted) return false;
    const trace = traces.get(wanted);
    if (trace !== "added" && trace !== "already") return true;
    return [...config[family]!.values()].some((id) => id !== wanted && (isOwned(traces.get(id)) || (config.adopted.has(id) && traces.get(id) === "already")));
  });
}

/** Conseil pour un rôle donné à la main : `adoptes` n'agit pas sur un ancien membre, et le retire si le profil est masqué. */
export function foreignAdvice(member: { foreign: string[]; hidden: boolean; former: boolean }, label: (id: string) => string): string {
  const start = `Donné à la main, laissé en place : ${member.foreign.map(label).join(", ")}.`;
  if (member.former) return `${start} Cette personne n’est plus membre ici : retire-le à la main sur Discord si besoin.`;
  return `${start} Pour que GameNight ${member.hidden ? "le retire" : "le gère"}, ajoute son identifiant (${member.foreign.join(", ")}) dans « adoptes ».`;
}

/** Numéro du jour à Paris : fait tourner les lots de la tâche planifiée. */
export function parisDayNumber(now: Date): number {
  return Date.parse(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(now)}T00:00:00Z`) / 86_400_000;
}

/**
 * Lot du jour : le départ avance de `size` places par jour dans la liste COMPLÈTE, puis on garde les `size` premiers retenus.
 * Toute la liste passe donc en `ceil(longueur / size)` jours, même si certains membres retenus restent toujours refusés.
 */
export function dailyLot<T>(items: readonly T[], day: number, size: number, keep: (item: T) => boolean = () => true): T[] {
  const start = items.length > 0 ? (day * size) % items.length : 0;
  return [...items.slice(start), ...items.slice(0, start)].filter(keep).slice(0, size);
}

export type GuildInspection = { problems: string[]; warnings: string[] };
const MANAGE_ROLES = BigInt(1) << BigInt(28);
const ADMINISTRATOR = BigInt(1) << BigInt(3);

/** Contrôle des rôles déclarés. Un seul `problems` bloque toute écriture ; `warnings` gêne seulement l'affichage. */
export function inspectRankRoles(input: {
  config: RankRolesConfig;
  guildId: string;
  roles: readonly GuildRole[];
  /** Rôles qui servent déjà à autre chose (Irregular, champion, jeux, soutiens, équipes). */
  reserved: ReadonlySet<string>;
  /** Absents au moment d'écrire : contrôlés à la mise en file. */
  botRoleIds?: readonly string[];
  channels?: ReadonlyArray<{ name: string; permission_overwrites: ReadonlyArray<{ id: string; type: number; allow: string; deny: string }> }>;
}): GuildInspection {
  const problems: string[] = [];
  const warnings: string[] = [];
  const byId = new Map(input.roles.map((role) => [role.id, role]));
  const botTop = input.botRoleIds ? Math.max(0, ...input.botRoleIds.map((id) => byId.get(id)?.position ?? 0)) : null;
  if (input.botRoleIds) {
    const permissions = botGuildPermissions(input.guildId, input.botRoleIds, input.roles);
    if (!(permissions & (MANAGE_ROLES | ADMINISTRATOR))) problems.push("Le bot n’a pas la permission « Gérer les rôles ».");
  }
  for (const family of FAMILIES) {
    for (const [key, id] of input.config[family] ?? []) {
      const role = byId.get(id);
      if (!role) {
        problems.push(`${key} : le rôle ${id} n’existe pas sur ce serveur.`);
        continue;
      }
      if (isPersonalRole(role.name)) problems.push(`${key} : « ${role.name} » est un rôle personnel, GameNight n’y touche jamais. Retire son identifiant de la correspondance.`);
      if (id === input.guildId || role.managed) problems.push(`${key} : « ${role.name} » est géré par Discord ou par une intégration.`);
      if (role.permissions !== "0") problems.push(`${key} : « ${role.name} » donne des permissions. Il doit n’en avoir aucune.`);
      if (input.reserved.has(id)) problems.push(`${key} : « ${role.name} » sert déjà à une autre fonction de GameNight.`);
      if (botTop !== null && role.position >= botTop) problems.push(`${key} : « ${role.name} » est plus haut que le rôle du bot. Place le rôle du bot au-dessus.`);
      const channels = (input.channels ?? []).filter((channel) => channel.permission_overwrites.some((entry) => entry.type === 0 && entry.id === id && (entry.allow !== "0" || entry.deny !== "0")));
      if (channels.length) problems.push(`${key} : « ${role.name} » règle l’accès à ${channels.length} ${plural(channels.length, "salon")}, dont « ${channels[0].name} ». Utilise un rôle neuf, sinon un changement de rang ouvrirait ou fermerait un salon.`);
      if (family === "rangs" && role.hoist === false) warnings.push(`${key} : active « Afficher séparément » sur « ${role.name} ».`);
      if (family === "rangs" && role.color) warnings.push(`${key} : « ${role.name} » a une couleur, elle peut masquer celle du grade.`);
      if (family === "grades" && role.color === 0) warnings.push(`${key} : « ${role.name} » n’a pas de couleur.`);
      if (family === "grades" && role.hoist) warnings.push(`${key} : désactive « Afficher séparément » sur « ${role.name} ».`);
    }
  }
  // Discord classe les groupes de la liste par position : l'ordre des rôles de rang doit suivre l'ordre de la Tour.
  const positions = RANK_ROLE_BLUEPRINT.flatMap((rank) => byId.get(input.config.rangs?.get(rank.key) ?? "")?.position ?? []);
  if (positions.some((position, index) => index > 0 && position >= positions[index - 1])) warnings.push("L’ordre des rôles de rang sur Discord ne suit pas l’ordre de la Tour.");
  const ours = new Set(configuredRoleIds(input.config));
  const lowestGrade = Math.min(...[...(input.config.grades?.values() ?? [])].map((id) => byId.get(id)?.position ?? Infinity));
  const coloured = input.roles.filter((role) => !ours.has(role.id) && role.color && role.position > lowestGrade);
  if (Number.isFinite(lowestGrade) && coloured.length) warnings.push(`${coloured.length} ${plural(coloured.length, "autre rôle coloré", "autres rôles colorés")} au-dessus des grades (dont « ${coloured[0].name} ») : leur couleur l’emporte pour les membres qui les portent.`);
  if (input.roles.length >= GUILD_ROLE_LIMIT - 10) warnings.push(`${input.roles.length} rôles sur ${GUILD_ROLE_LIMIT} : la limite de Discord est proche.`);
  return { problems, warnings };
}

/** Rôles existants qui PORTENT le nom d'un rang ou d'un grade : proposés à l'écran, jamais utilisés sans déclaration. */
export function adoptionCandidates(roles: readonly GuildRole[], normalize: (name: string) => string): Array<{ key: string; id: string; name: string }> {
  return FAMILIES.flatMap((family) => BLUEPRINT[family].flatMap(({ key, name }) => roles
    .filter((role) => !role.managed && [normalize(key), normalize(name)].includes(normalize(role.name)))
    .map((role) => ({ key, id: role.id, name: role.name }))));
}
