import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  community: vi.fn(),
  user: vi.fn(),
  membership: vi.fn(),
  badgeCount: vi.fn(),
  gameCount: vi.fn(),
  teams: vi.fn(),
  stats: vi.fn(),
  tower: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    community: { findFirst: mocks.community },
    user: { findUnique: mocks.user },
    membership: { findUnique: mocks.membership },
    userBadge: { count: mocks.badgeCount },
    userGame: { count: mocks.gameCount },
    communityTeamMember: { findMany: mocks.teams },
  },
}));
vi.mock("@/lib/member-stats", () => ({ getMemberStats: mocks.stats }));
vi.mock("@/lib/tower-personal-progress", () => ({ getTowerPersonalProgress: mocks.tower }));

import { loadCommunityProfile } from "./discord-community-profile";
import { buildHelpContent, handleSignedCommunityInteraction, renderProfile } from "./discord-community-commands";

const APP = "100000000000000001";
const GUILD = "100000000000000002";
const USER = "100000000000000004";

beforeEach(() => {
  vi.stubEnv("DISCORD_CLIENT_ID", APP);
  vi.stubEnv("DISCORD_ROLE_COMMAND_ENABLED", "");
  vi.stubEnv("DISCORD_PROFILE_COMMAND_ENABLED", "");
  vi.stubEnv("DISCORD_BOOSTER_ENABLED", "");
  vi.stubEnv("DISCORD_BOT_TOKEN", "bot-token");
  vi.stubEnv("TOWER_CHALLENGES_ENABLED", "");
  vi.stubEnv("COMMUNITY_SETUP_COMMAND_ENABLED", "");
  vi.stubEnv("VERCEL_ENV", "");
  mocks.community.mockResolvedValue({ id: "community-1", name: "The Tower", towerLevelsPerFloor: 10 });
  mocks.user.mockResolvedValue({ id: "user-1", discordName: "Maxime" });
  mocks.membership.mockResolvedValue({ status: "ACTIVE" });
  mocks.badgeCount.mockResolvedValue(7);
  mocks.gameCount.mockResolvedValue(42);
  mocks.teams.mockResolvedValue([]);
  mocks.stats.mockResolvedValue({ xpTotal: 800, xpLifetime: 800, streakCount: 0, streakLastActiveAt: null, bestStreakCount: 0, tournamentsParticipatedCount: 0 });
  mocks.tower.mockResolvedValue({ status: "PROGRESS", floorsClimbed: "12", completedSeasons: 1, rank: { name: "X" }, next: null });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  for (const mock of Object.values(mocks)) mock.mockReset();
});

describe("/aide", () => {
  it("reflète l'état réel des variables, sans promettre une commande inactive", () => {
    const off = buildHelpContent({} as NodeJS.ProcessEnv);
    expect(off).toContain("/role");
    // 07/12 : /aide dit que les commandes marchent partout, et que les preuves se postent dans #épreuves.
    expect(off).toContain("tous les salons");
    expect(off).toContain("⚡・épreuves");
    expect(off).toContain("en attente d’activation");
    expect(off).not.toContain("actif");

    const on = buildHelpContent({
      DISCORD_ROLE_COMMAND_ENABLED: "true",
      TOWER_CHALLENGES_ENABLED: "true",
      DISCORD_PROFILE_COMMAND_ENABLED: "true",
      DISCORD_FAMILLE_COMMAND_ENABLED: "true",
      DISCORD_NOTIFS_COMMAND_ENABLED: "true",
      COMMUNITY_SETUP_COMMAND_ENABLED: "true",
      DISCORD_BOOSTER_ENABLED: "true",
      DISCORD_SESSION_COMMAND_ENABLED: "true",
      DISCORD_TOURNAMENT_COMMAND_ENABLED: "true",
      DISCORD_PLAYER_COMMAND_ENABLED: "true",
      DISCORD_PROJECT_COMMAND_ENABLED: "true",
      DISCORD_PROJECT_WRITE_ENABLED: "true",
    } as unknown as NodeJS.ProcessEnv);
    expect(on).toContain("actif");
    expect(on).not.toContain("en attente d’activation");
    expect(on).toContain("Aucune commande ne donne de permission administrative");
  });

  it("annonce /famille selon son interrupteur et garde /equipe comme alias", () => {
    const offLine = buildHelpContent({} as NodeJS.ProcessEnv).split("\n").find((line) => line.includes("/famille")) ?? "";
    expect(offLine).toContain("`liste`");
    expect(offLine).toContain("en attente d’activation");
    expect(offLine).toContain("`/equipe` reste l’alias");
    const onLine = buildHelpContent({ DISCORD_FAMILLE_COMMAND_ENABLED: "true" } as unknown as NodeJS.ProcessEnv)
      .split("\n")
      .find((line) => line.includes("/famille")) ?? "";
    expect(onLine).not.toContain("en attente d’activation");
    expect(onLine).toContain("actif");
  });

  it("liste /projet avec ses sous-commandes selon les interrupteurs (production du 24/11 : absente de /aide)", () => {
    const sub = ["liste", "voir", "rejoindre", "quitter", "recrutement", "espace"];
    const off = buildHelpContent({} as NodeJS.ProcessEnv);
    expect(off).toContain("/projet");
    expect(off).toContain("en attente d’activation");
    const read = buildHelpContent({ DISCORD_PROJECT_COMMAND_ENABLED: "true" } as unknown as NodeJS.ProcessEnv);
    const readLine = read.split("\n").find((line) => line.includes("/projet")) ?? "";
    expect(readLine).toContain("`liste`");
    expect(readLine).toContain("`voir`");
    expect(readLine).not.toContain("`quitter`");
    expect(readLine).toContain("lecture seule");
    const writeOnly = buildHelpContent({ DISCORD_PROJECT_WRITE_ENABLED: "true" } as unknown as NodeJS.ProcessEnv);
    expect(writeOnly.split("\n").find((line) => line.includes("/projet"))).not.toContain("`quitter`");
    const full = buildHelpContent({ DISCORD_PROJECT_COMMAND_ENABLED: "true", DISCORD_PROJECT_WRITE_ENABLED: "true" } as unknown as NodeJS.ProcessEnv);
    const fullLine = full.split("\n").find((line) => line.includes("/projet")) ?? "";
    for (const name of sub) expect(fullLine).toContain(`\`${name}\``);
    // /projet ne crée plus de famille : il renvoie vers /famille creer, toujours annoncé.
    expect(fullLine).not.toContain("salons privés");
    for (const line of [readLine, fullLine]) expect(line).toContain("/famille creer");
  });

  it("liste toutes les sous-commandes de /famille, celles du manifeste (le créateur seul pour dissoudre et titre)", async () => {
    const help = buildHelpContent({} as NodeJS.ProcessEnv);
    const line = help.split("\n").find((candidate) => candidate.startsWith("• `/famille`")) ?? "";
    const manifest = (await import("../../scripts/discord-commands.json")).default as Array<{ name: string; options?: Array<{ name: string }> }>;
    const names = manifest.find((command) => command.name === "famille")?.options?.map((option) => option.name) ?? [];
    expect(names).toEqual(["liste", "moi", "rejoindre", "creer", "inviter", "quitter", "dissoudre", "titre", "infos"]);
    for (const name of names) expect(line).toContain(`\`${name}\``);
    expect(line).toContain("50 joueurs");
    expect(line).toContain("honorifique");
    expect(line).toContain("/equipe");
  });

  it("les sous-commandes annoncées pour /projet sont celles du manifeste", async () => {
    const manifest = (await import("../../scripts/discord-commands.json")).default as Array<{ name: string; options?: Array<{ name: string }> }>;
    const names = manifest.find((command) => command.name === "projet")?.options?.map((option) => option.name);
    expect(names).toEqual(["liste", "voir", "rejoindre", "quitter", "creer", "valider"]);
  });

  it("répond en privé et ne dépend d'aucune activation", () => {
    const output = handleSignedCommunityInteraction(
      {
        type: 2,
        id: "100000000000000030",
        application_id: APP,
        token: "token",
        guild_id: GUILD,
        member: { user: { id: USER, username: "maxime", bot: false } },
        data: { name: "aide" },
      },
      String(Math.floor(Date.now() / 1000))
    );
    expect(output.status).toBe(200);
    expect(output.body).toMatchObject({ type: 4, data: { flags: 64 } });
    expect(JSON.stringify(output.body)).toContain("/profil");
    expect(output.runCommunity).toBeUndefined();
  });

  it("refuse un MP, un horodatage ancien ou une autre application", () => {
    const base = {
      type: 2,
      id: "100000000000000030",
      application_id: APP,
      token: "token",
      member: { user: { id: USER, username: "maxime" } },
      data: { name: "aide" },
    };
    const now = String(Math.floor(Date.now() / 1000));
    expect(JSON.stringify(handleSignedCommunityInteraction(base, now).body)).toContain("dans le serveur");
    expect(handleSignedCommunityInteraction({ ...base, guild_id: GUILD }, String(Number(now) - 400)).status).toBe(400);
    expect(handleSignedCommunityInteraction({ ...base, guild_id: GUILD, application_id: "100000000000000099" }, now).status).toBe(400);
  });
});

describe("/profil", () => {
  const body = {
    type: 2,
    id: "100000000000000031",
    application_id: APP,
    token: "token-profil",
    guild_id: GUILD,
    member: { user: { id: USER, username: "maxime", bot: false } },
    data: { name: "profil" },
  };

  it("reste fermée par défaut", async () => {
    const output = handleSignedCommunityInteraction(body, String(Math.floor(Date.now() / 1000)));
    expect(JSON.stringify(output.body)).toContain("pas encore ouverte");
    expect(output.runCommunity).toBeUndefined();
    expect(mocks.community).not.toHaveBeenCalled();
  });

  it("acquitte puis publie le profil en privé", async () => {
    vi.stubEnv("DISCORD_PROFILE_COMMAND_ENABLED", "true");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "1", channel_id: "2" }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const output = handleSignedCommunityInteraction(body, String(Math.floor(Date.now() / 1000)));
    expect(output.body).toMatchObject({ type: 5 });
    await output.runCommunity?.();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body)) as { content: string };
    expect(sent.content).toContain("Maxime");
    expect(sent.content).toContain("Niveau 5 · Argent");
    expect(sent.content).not.toContain("étage");
    expect(sent.content).not.toContain(USER);
  });
});

describe("chargement du profil communautaire", () => {
  it("refuse un identifiant invalide, un serveur inconnu et un non-membre", async () => {
    expect((await loadCommunityProfile({ guildId: "abc", discordId: USER })).status).toBe("INVALID");
    mocks.community.mockResolvedValue(null);
    expect((await loadCommunityProfile({ guildId: GUILD, discordId: USER })).status).toBe("NOT_MEMBER");
    mocks.community.mockResolvedValue({ id: "community-1", name: "The Tower", towerLevelsPerFloor: 10 });
    mocks.membership.mockResolvedValue({ status: "PENDING" });
    expect((await loadCommunityProfile({ guildId: GUILD, discordId: USER })).status).toBe("NOT_MEMBER");
  });

  it("réutilise le barème XP existant et n'affiche pas d'étages de défi quand Tower est éteint", async () => {
    const result = await loadCommunityProfile({ guildId: GUILD, discordId: USER });
    expect(result.status).toBe("PROFILE");
    if (result.status !== "PROFILE") return;
    expect(result.profile.level).toBe(5);
    expect(result.profile.floor).toBe(1);
    expect(result.profile.floorsWon).toBeNull();
    expect(mocks.tower).not.toHaveBeenCalled();
    expect(result.profile.badges).toBe(7);
    expect(result.profile.games).toBe(42);
  });

  it("ajoute les étages gagnés et les familles quand Tower est actif", async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    mocks.teams.mockResolvedValue([
      { team: { name: "Paped", createdById: "user-0", captainId: "user-1", maxMembers: 8, game: { name: "Deep Rock Galactic" }, _count: { members: 6 } } },
    ]);
    const result = await loadCommunityProfile({ guildId: GUILD, discordId: USER });
    expect(result.status).toBe("PROFILE");
    if (result.status !== "PROFILE") return;
    expect(result.profile.floorsWon).toBe("12");
    expect(result.profile.teams).toEqual([
      { name: "Paped", game: "Deep Rock Galactic", captain: true, members: 6, maxMembers: 8 },
    ]);
    const content = renderProfile(result.profile);
    expect(content).toContain("Étages gagnés par les défis : 12");
    expect(content).toContain("**Paped** (Deep Rock Galactic) · capitaine · 6/50");
  });

  it("n'affiche ni identifiant Discord ni donnée privée", async () => {
    const result = await loadCommunityProfile({ guildId: GUILD, discordId: USER });
    if (result.status !== "PROFILE") throw new Error("profil attendu");
    const content = renderProfile(result.profile);
    expect(content).not.toContain(USER);
    expect(content).not.toContain("token");
    expect(content).toContain("Familles : aucune pour le moment.");
  });
});

describe("/boost", () => {
  const body = {
    type: 2,
    id: "100000000000000032",
    application_id: APP,
    token: "token-boost",
    guild_id: GUILD,
    member: { user: { id: USER, username: "maxime", bot: false } },
    data: { name: "boost" },
  };
  const now = () => String(Math.floor(Date.now() / 1000));
  const reply = (payload: unknown) =>
    new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });

  it("reste fermée par défaut, sans aucun appel Discord", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const output = handleSignedCommunityInteraction(body, now());
    expect(JSON.stringify(output.body)).toContain("pas encore ouverts");
    expect(output.runCommunity).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lit le statut Booster à la source Discord et le publie en privé", async () => {
    vi.stubEnv("DISCORD_BOOSTER_ENABLED", "true");
    const fetchMock = vi.fn(async (input: unknown, init?: { method?: string }) => {
      if ((init?.method ?? "GET").toUpperCase() === "PATCH") return reply({ id: "1", channel_id: "2" });
      return reply({ roles: [], premium_since: "2026-11-01T10:00:00.000+00:00" });
    });
    vi.stubGlobal("fetch", fetchMock);
    const output = handleSignedCommunityInteraction(body, now());
    expect(output.body).toMatchObject({ type: 5 });
    await output.runCommunity?.();
    const patched = fetchMock.mock.calls.find((call) => (call[1]?.method ?? "").toUpperCase() === "PATCH");
    expect(patched).toBeDefined();
    const content = JSON.parse(String((patched![1] as { body: string }).body)).content as string;
    expect(content).toContain("Statut de soutien vérifié");
    expect(content).toMatch(/<t:\d+:D>/);
    expect(content).toContain("**Déjà appliqué dans GameNight**");
  });

  it("signale un membre qui ne booste pas, sans supprimer de données", async () => {
    vi.stubEnv("DISCORD_BOOSTER_ENABLED", "true");
    const fetchMock = vi.fn(async (_input: unknown, init?: { method?: string }) =>
      (init?.method ?? "GET").toUpperCase() === "PATCH" ? reply({ id: "1", channel_id: "2" }) : reply({ roles: [], premium_since: null })
    );
    vi.stubGlobal("fetch", fetchMock);
    const output = handleSignedCommunityInteraction(body, now());
    await output.runCommunity?.();
    const patched = fetchMock.mock.calls.find((call) => (call[1]?.method ?? "").toUpperCase() === "PATCH");
    const content = JSON.parse(String((patched![1] as { body: string }).body)).content as string;
    expect(content).toContain("ne boosts pas");
    expect(content).toContain("restent intactes");
    // Un non-booster voit les mêmes avantages en préparation : aucun n’est actif par défaut.
    expect(content).toContain("_en préparation_");
  });

  it("n'affirme jamais qu'un membre ne booste pas quand Discord échoue", async () => {
    vi.stubEnv("DISCORD_BOOSTER_ENABLED", "true");
    const fetchMock = vi.fn(async (_input: unknown, init?: { method?: string }) => {
      if ((init?.method ?? "GET").toUpperCase() === "PATCH") return reply({ id: "1", channel_id: "2" });
      return new Response(JSON.stringify({ message: "Unknown Member", code: 10007 }), { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const output = handleSignedCommunityInteraction(body, now());
    await output.runCommunity?.();
    const patched = fetchMock.mock.calls.find((call) => (call[1]?.method ?? "").toUpperCase() === "PATCH");
    const content = JSON.parse(String((patched![1] as { body: string }).body)).content as string;
    expect(content).toContain("Impossible de vérifier");
    expect(content).not.toContain("ne boosts pas");
  });
});
