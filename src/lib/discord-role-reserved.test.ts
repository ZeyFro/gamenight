import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(async () => ({ id: "user-1", memberships: [{ id: "m1" }] })),
  communityFindFirst: vi.fn(async () => ({ id: "community-1", gameRoleIds: [] as string[] })),
  gameFindMany: vi.fn(),
  tagUpsert: vi.fn(async () => ({ id: "tag-1" })),
  support: vi.fn(async (): Promise<{ roleId: string } | null> => null),
  teams: vi.fn(async (): Promise<Array<{ roleId: string }>> => []),
  list: vi.fn(),
  requests: vi.fn(async (): Promise<Array<{ roleId: string }>> => []),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: mocks.findUnique },
    community: { findFirst: mocks.communityFindFirst },
    game: { findMany: mocks.gameFindMany },
    tag: { upsert: mocks.tagUpsert, findUnique: vi.fn(async () => ({ id: "tag-1" })) },
    userTag: { upsert: vi.fn(), deleteMany: vi.fn(async () => ({ count: 0 })) },
    cronLock: { upsert: vi.fn(), createMany: vi.fn(async () => ({ count: 1 })), updateMany: vi.fn(async () => ({ count: 1 })) },
  },
}));
vi.mock("@/lib/community-scoped-client", () => ({
  scopedPrismaForCommunityId: async () => ({
    boosterSupportSpace: { findFirst: mocks.support },
    discordTeamSpace: { findMany: mocks.teams },
    discordRoleRequest: { findMany: mocks.requests },
  }),
}));

import { runRoleCommand } from "./discord-role-command";
import { buildRoleAutocompleteResponse } from "./discord-role-autocomplete";

const APP = "100000000000000001";
const GUILD = "100000000000000002";
const USER = "100000000000000004";
const BOT = "100000000000000009";
const BOT_ROLE = "100000000000000050";
const MANAGE_ROLES = String(BigInt(1) << BigInt(28));

// Rôles sans permission et sous le bot : seuls le nom ou l'identifiant les protègent.
const RESERVED = [
  "Tour · Souverain", "Tour · Régulier", "Tour · Ranker", "Grade · Légende", "Grade Bronze",
  "Irregular", "Ranker", "High Ranker", "Régulars", "⭐ Irregular ⭐", "Champion de saison", "Soutien de la Tour",
];
const id = (n: number) => `1000000000000001${String(n).padStart(2, "0")}`;
const reservedRoles = RESERVED.map((name, index) => ({ id: id(index), name, position: index + 1, permissions: "0", managed: false }));
const bot = { id: BOT_ROLE, name: "GameNight", position: 40, permissions: MANAGE_ROLES, managed: false };
const game = { id: id(30), name: "Valheim", position: 20, permissions: "0", managed: false };
const renamed = { id: id(31), name: "Le Trône", position: 21, permissions: "0", managed: false };
const team = { id: id(32), name: "Hades II", position: 22, permissions: "0", managed: false };
const unknown = { id: id(33), name: "Cercle secret", position: 23, permissions: "0", managed: false };

let writes: string[] = [];
let memberRoles: string[] = [];
let guildRoles = [bot, game, ...reservedRoles];
const json = (status: number, payload?: unknown) =>
  payload === undefined ? new Response(null, { status }) : new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  writes = [];
  memberRoles = [];
  guildRoles = [bot, game, ...reservedRoles];
  // Même un jeu du catalogue portant un nom réservé n'ouvre rien.
  mocks.gameFindMany.mockResolvedValue([...RESERVED, "Valheim", "Hades II", "Le Trône"].map((name) => ({ name })));
  mocks.support.mockResolvedValue(null);
  mocks.teams.mockResolvedValue([]);
  mocks.requests.mockResolvedValue([]);
  mocks.communityFindFirst.mockResolvedValue({ id: "community-1", gameRoleIds: [game.id] });
  vi.stubEnv("DISCORD_BOT_TOKEN", "bot-token");
  vi.stubEnv("DISCORD_CLIENT_ID", APP);
  vi.stubEnv("DISCORD_ROLE_COMMAND_ENABLED", "true");
  vi.stubEnv("DISCORD_ROLE_SELF_CREATION_ENABLED", "true");
  vi.stubEnv("DISCORD_ROLE_AUTOCREATE_ENABLED", "");
  vi.stubEnv("TOWER_SEASON_CHAMPION_ROLE_ID", "");
  vi.stubEnv("TOWER_IRREGULAR_DISCORD_ROLE_ID", "");
  vi.stubEnv("DISCORD_RANK_ROLES_MAP", "");
  vi.stubGlobal("fetch", vi.fn(async (input: unknown, init?: { method?: string }) => {
    const path = new URL(String(input)).pathname.replace("/api/v10", "");
    const method = (init?.method ?? "GET").toUpperCase();
    if (method !== "GET") {
      writes.push(`${method} ${path}`);
      return method === "POST" ? json(201, { id: id(60), name: "x" }) : json(204);
    }
    if (path === `/guilds/${GUILD}/roles`) return json(200, guildRoles);
    if (path === `/guilds/${GUILD}/members/${USER}`) return json(200, { roles: memberRoles });
    if (path === `/guilds/${GUILD}/members/${BOT}`) return json(200, { roles: [BOT_ROLE] });
    if (path === "/users/@me") return json(200, { id: BOT });
    return json(404, { message: "route non simulée", code: 0 });
  }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const run = (sub: "chercher" | "attribuer" | "creer" | "retirer", jeu: string) =>
  runRoleCommand({ sub, query: jeu, guildId: GUILD, invokerId: USER, invokerPermissions: "0" });

describe("/role : rôles de rang, de grade et de prestige (#1098, #1099)", () => {
  it.each(RESERVED)("« %s » n'est ni attribué, ni créé, ni retiré, ni proposé", async (name) => {
    for (const sub of ["attribuer", "creer"] as const) expect(await run(sub, name)).not.toContain("✅");
    memberRoles = reservedRoles.map((role) => role.id);
    expect(await run("retirer", name)).not.toContain("✅");
    expect(await run("chercher", name)).not.toContain("jeu:");
    expect(writes).toEqual([]);
    expect(mocks.tagUpsert).not.toHaveBeenCalled();
  });

  it("refuse aussi un nom réservé qui n'existe pas encore sur le serveur (création)", async () => {
    guildRoles = [bot, game];
    for (const name of ["Irregular", "Grade · Or"]) expect(await run("creer", name)).not.toContain("✅");
    expect(writes).toEqual([]);
  });

  it("refuse par défaut un rôle qui n'est pas un rôle de jeu, sans permission ni nom réservé", async () => {
    guildRoles = [bot, game, unknown];
    expect(await run("attribuer", "Cercle secret")).not.toContain("✅");
    memberRoles = [unknown.id];
    expect(await run("retirer", "Cercle secret")).not.toContain("✅");
    expect(writes).toEqual([]);
  });

  it("la portée se limite à la liste, au séparateur et aux rôles créés par /role", async () => {
    expect(await run("attribuer", "Valheim")).toContain("✅");
    writes = [];
    guildRoles = [bot, team];
    for (const sub of ["attribuer", "creer"] as const) expect(await run(sub, team.name)).not.toContain("✅");
    memberRoles = [team.id];
    expect(await run("retirer", team.name)).not.toContain("✅");
    expect(await run("chercher", team.name)).not.toContain("jeu:");
    expect(writes).toEqual([]);
    memberRoles = [];
    mocks.requests.mockResolvedValue([{ roleId: team.id }]);
    expect(await run("attribuer", team.name)).toContain("✅");
    guildRoles = [bot, unknown];
    mocks.communityFindFirst.mockResolvedValue({ id: "community-1", gameRoleIds: [unknown.id] });
    expect(await run("attribuer", "Cercle secret")).toContain("✅");
    mocks.communityFindFirst.mockResolvedValue({ id: "community-1", gameRoleIds: [] });
    guildRoles = [bot, { ...unknown, position: 5 }, { id: id(61), name: "━━ JEUX ━━", position: 6, permissions: "0", managed: false }];
    expect(await run("attribuer", "Cercle secret")).toContain("✅");
  });

  it.each([
    ["champion de saison (variable)", () => vi.stubEnv("TOWER_SEASON_CHAMPION_ROLE_ID", renamed.id), renamed],
    ["Irregular renommé (variable)", () => vi.stubEnv("TOWER_IRREGULAR_DISCORD_ROLE_ID", renamed.id), renamed],
    ["rang ou grade renommé (DISCORD_RANK_ROLES_MAP)", () => vi.stubEnv("DISCORD_RANK_ROLES_MAP", JSON.stringify({ [GUILD]: { rangs: { Souverain: renamed.id } } })), renamed],
    ["soutien booster", () => mocks.support.mockResolvedValue({ roleId: renamed.id }), renamed],
    ["équipe", () => mocks.teams.mockResolvedValue([{ roleId: team.id }]), team],
  ])("refuse le rôle réservé par identifiant : %s", async (_label, arrange, role) => {
    arrange();
    guildRoles = [bot, role];
    expect(await run("attribuer", role.name)).not.toContain("✅");
    expect(writes).toEqual([]);
  });

  it("l'autocomplétion ne propose que des rôles de jeu", async () => {
    guildRoles = [bot, game, unknown, ...reservedRoles];
    for (const sub of ["chercher", "attribuer", "creer", "retirer"]) {
      const response = await buildRoleAutocompleteResponse(
        { type: 4, application_id: APP, guild_id: GUILD, data: { name: "role", options: [{ name: sub, options: [{ name: "jeu", focused: true, value: "" }] }] } },
        String(Math.floor(Date.now() / 1000)),
      );
      expect(response.body?.data.choices.map((choice) => choice.name)).toEqual(["Valheim"]);
    }
  });
});
