import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  communityId: vi.fn(), list: vi.fn(), join: vi.fn(), user: vi.fn(), community: vi.fn(), edit: vi.fn(), cooldownEnd: vi.fn(),
}));
vi.mock("@/lib/community-teams", () => ({
  getCommunityTeamsCommunityId: mocks.communityId,
  listCommunityTeams: mocks.list,
  joinCommunityTeam: mocks.join,
  teamCooldownEndFor: mocks.cooldownEnd,
}));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.user }, community: { findUnique: mocks.community } } }));
vi.mock("@/lib/discord-rest", () => ({ editSetupResponse: mocks.edit }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));

import { handleSignedTeamCommand, isFamilleCommandEnabled } from "./discord-team-command";

const guildId = "123456789012345678";
let discordId = "234567890123456789";
let seq = 0;
const teamId = "team-1";
const team = (overrides: Record<string, unknown> = {}) => ({
  id: teamId, name: "Valheim", platform: "PC", maxMembers: 6, isRecruiting: true, recruitmentMode: "OPEN",
  _count: { members: 3 }, game: { name: "Valheim" }, members: [{ userId: "user-1" }],
  ...overrides,
});
const input = (subcommand: string, options?: unknown[], overrides: Record<string, unknown> = {}) => ({
  type: 2,
  application_id: "345678901234567890",
  token: "private-interaction-token",
  guild_id: guildId,
  member: { user: { id: discordId } },
  data: { name: "equipe", options: [{ type: 1, name: subcommand, ...(options ? { options } : {}) }] },
  ...overrides,
});
const familleInput = (subcommand: string, options?: unknown[], overrides: Record<string, unknown> = {}) => ({
  ...input(subcommand, options, overrides),
  data: { name: "famille", options: [{ type: 1, name: subcommand, ...(options ? { options } : {}) }] },
});

async function finish(output: ReturnType<typeof handleSignedTeamCommand>) {
  expect(output.body).toEqual({ type: 5, data: { flags: 64 } });
  expect(mocks.edit).not.toHaveBeenCalled();
  await output.runTeam?.();
  return mocks.edit.mock.calls.at(-1)?.[0].content as string;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DISCORD_FAMILLE_COMMAND_ENABLED", "");
  discordId = `23456789012${String(++seq).padStart(7, "0")}`; // id unique par test : le compteur de débit est global au process
  mocks.user.mockResolvedValue({ id: "user-1" });
  mocks.communityId.mockResolvedValue("community-1");
  mocks.community.mockResolvedValue({ discordGuildId: guildId, status: "ACTIVE", communityTeamsEnabled: true });
  mocks.list.mockResolvedValue([]);
  mocks.join.mockResolvedValue("joined");
  mocks.edit.mockResolvedValue({ ok: true, data: { messageId: "message-1" } });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("/equipe", () => {
  it("liste uniquement les équipes ouvertes avec des places, en éphémère", async () => {
    mocks.list.mockResolvedValue([
      team({ id: "open", name: "Ouverte", _count: { members: 3 } }),
      team({ id: "full", name: "Pleine", _count: { members: 50 } }),
      team({ id: "legacy", name: "Ancienne", maxMembers: 4, _count: { members: 4 } }),
      team({ id: "closed", name: "Fermée", isRecruiting: false }),
    ]);
    const output = handleSignedTeamCommand(input("liste"));
    const text = await finish(output);
    expect(mocks.list).toHaveBeenCalledWith("user-1", "community-1");
    expect(text).toContain("Ouverte");
    expect(text).toContain("ID open");
    expect(text).not.toContain("Pleine");
    expect(text).toContain("ID legacy"); // maxMembers 4 hérité de l'ancien projet : 4/50, toujours ouverte
    expect(text).toContain("4/50");
    expect(text).not.toContain("Fermée");
  });

  it("moi ne montre que les équipes où l’utilisateur est membre", async () => {
    mocks.list.mockResolvedValue([
      team({ id: "mine", name: "Mon équipe", members: [{ userId: "user-1" }] }),
      team({ id: "other", name: "Autre équipe", members: [{ userId: "user-2" }] }),
    ]);
    const text = await finish(handleSignedTeamCommand(input("moi")));
    expect(text).toContain("Mon équipe");
    expect(text).not.toContain("Autre équipe");
  });

  it("rejoindre transmet l’identifiant au service qui revérifie les règles d’entrée", async () => {
    const text = await finish(handleSignedTeamCommand(input("rejoindre", [{ type: 3, name: "equipe_id", value: teamId }])));
    expect(mocks.join).toHaveBeenCalledWith("user-1", "community-1", teamId);
    expect(text).toContain("Tu as rejoint");
  });

  it("rejoindre pendant le délai de 7 jours : le refus donne la date de fin (Europe/Paris)", async () => {
    mocks.join.mockResolvedValue("cooldown");
    mocks.cooldownEnd.mockResolvedValue(new Date(Date.UTC(2026, 11, 7, 20, 0)));
    const text = await finish(handleSignedTeamCommand(input("rejoindre", [{ type: 3, name: "equipe_id", value: teamId }])));
    expect(text).toContain("jusqu’au lun. 7 déc. à 21:00");
  });

  it("refuse une commande en message privé avant toute lecture ou écriture", () => {
    const output = handleSignedTeamCommand(input("liste", undefined, { guild_id: undefined, member: undefined }));
    expect(output.body).toMatchObject({ data: { flags: 64, content: expect.stringContaining("serveur") } });
    expect(output.runTeam).toBeUndefined();
    expect(mocks.user).not.toHaveBeenCalled();
  });

  it("refuse une équipe d’un autre serveur", async () => {
    mocks.community.mockResolvedValue({ discordGuildId: "987654321098765432", status: "ACTIVE", communityTeamsEnabled: true });
    const text = await finish(handleSignedTeamCommand(input("rejoindre", [{ type: 3, name: "equipe_id", value: teamId }])));
    expect(text).toContain("Sélectionne ce serveur");
    expect(mocks.join).not.toHaveBeenCalled();
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("refuse un identifiant manquant ou une sous-commande forgée", () => {
    const missingId = handleSignedTeamCommand(input("rejoindre"));
    expect(missingId.body).toMatchObject({ data: { flags: 64, content: expect.stringContaining("identifiant") } });
    const forged = handleSignedTeamCommand(input("liste", [{ type: 3, name: "equipe_id", value: teamId }]));
    expect(forged.body).toMatchObject({ data: { flags: 64, content: "Commande invalide." } });
    expect(mocks.user).not.toHaveBeenCalled();
  });
  it("reste l’alias actif quand /famille est encore fermée", async () => {
    const text = await finish(handleSignedTeamCommand(input("liste")));
    expect(text).toContain("Aucune famille ne recrute pour le moment.");
  });

  it("limite le débit par discordId : la 6e commande est éphémère, sans DB ni runTeam", () => {
    for (let i = 0; i < 5; i++) expect(handleSignedTeamCommand(input("liste")).runTeam).toBeDefined();
    const blocked = handleSignedTeamCommand(input("liste"));
    expect(blocked.body).toMatchObject({ data: { flags: 64, content: "Trop de requêtes, réessaie dans une minute." } });
    expect(blocked.runTeam).toBeUndefined();
    expect(mocks.user).not.toHaveBeenCalled();
    expect(mocks.edit).not.toHaveBeenCalled();
    discordId = "345678901234567890";
    expect(handleSignedTeamCommand(input("liste")).runTeam).toBeDefined();
  });
});

describe("/famille — nouvelle commande, /equipe reste l’alias", () => {
  it("seule la valeur exacte `true` ouvre /famille", () => {
    for (const value of [undefined, "", "false", "TRUE", "1", "yes", " true"]) {
      vi.stubEnv("DISCORD_FAMILLE_COMMAND_ENABLED", value as string);
      expect(isFamilleCommandEnabled(), String(value)).toBe(false);
    }
    vi.stubEnv("DISCORD_FAMILLE_COMMAND_ENABLED", "true");
    expect(isFamilleCommandEnabled()).toBe(true);
  });

  it("fermée par défaut : réponse éphémère claire, aucune lecture ni écriture", () => {
    const output = handleSignedTeamCommand(familleInput("liste"));
    expect(output.body).toMatchObject({ data: { flags: 64, content: expect.stringContaining("en préparation") } });
    expect(JSON.stringify(output.body)).toContain("/equipe");
    expect(output.runTeam).toBeUndefined();
    expect(mocks.user).not.toHaveBeenCalled();
    expect(mocks.edit).not.toHaveBeenCalled();
  });

  it("ouverte : liste les familles et accepte famille_id comme equipe_id", async () => {
    vi.stubEnv("DISCORD_FAMILLE_COMMAND_ENABLED", "true");
    mocks.list.mockResolvedValue([team({ id: "open", name: "Maison Khun" })]);
    const text = await finish(handleSignedTeamCommand(familleInput("liste")));
    expect(text).toContain("Familles qui recrutent");
    expect(text).toContain("Maison Khun");

    mocks.edit.mockClear();
    const withFamilleId = await finish(
      handleSignedTeamCommand(familleInput("rejoindre", [{ type: 3, name: "famille_id", value: teamId }]))
    );
    expect(mocks.join).toHaveBeenCalledWith("user-1", "community-1", teamId);
    expect(withFamilleId).toBe("Tu as rejoint la famille.");

    mocks.edit.mockClear();
    discordId = "456789012345678901";
    const withEquipeId = await finish(
      handleSignedTeamCommand(familleInput("rejoindre", [{ type: 3, name: "equipe_id", value: teamId }]))
    );
    expect(withEquipeId).toBe("Tu as rejoint la famille.");
    expect(mocks.join).toHaveBeenCalledTimes(2);
  });

  it("l’alias /equipe répond avec le vocabulaire famille", async () => {
    const text = await finish(handleSignedTeamCommand(input("moi")));
    expect(text).toBe("Tu n’as pas de famille active dans ce serveur.");
  });
});
