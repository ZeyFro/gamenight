import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(), community: vi.fn(), communityId: vi.fn(), list: vi.fn(), get: vi.fn(), create: vi.fn(), apply: vi.fn(), withdraw: vi.fn(), decide: vi.fn(), edit: vi.fn(),
}));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.user }, community: { findUnique: mocks.community } } }));
vi.mock("@/lib/projects", () => ({
  getProjectsCommunityId: mocks.communityId, listProjects: mocks.list, getProject: mocks.get, createProject: mocks.create,
  applyToProject: mocks.apply, withdrawFromProject: mocks.withdraw, decideProjectEntry: mocks.decide,
}));
vi.mock("@/lib/discord-rest", () => ({ editSetupResponse: mocks.edit }));
vi.mock("@/lib/discord-links", () => ({ gameNightLine: (path: string) => `Fiche: https://gamenight.test${path}` }));

import { handleSignedProjectCommand } from "./discord-project-command";

const GUILD = "123456789012345678";
let sequence = 0;
const project = { id: "project-1", name: "Expédition", description: "Construire ensemble", gameName: "Valheim", maxEntries: 10, endsAt: new Date("2026-12-20T20:00:00Z"), status: "OPEN", organizerName: "Capitaine", isOrganizer: false, acceptedCount: 0, myEntry: null };
const input = (subcommand: string, options: Array<{ name: string; type: number; value?: unknown }> = []) => ({
  type: 2, application_id: "345678901234567890", token: "token-secret", guild_id: GUILD,
  member: { user: { id: `23456789012${String(++sequence).padStart(7, "0")}` } },
  data: { name: "projet", options: [{ type: 1, name: subcommand, ...(options.length ? { options } : {}) }] },
});
async function finish(out: ReturnType<typeof handleSignedProjectCommand>) { await out.runTeam?.(); return mocks.edit.mock.calls.at(-1)?.[0].content as string; }

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("PROJECT_ORGANIZER_ENABLED", "true");
  vi.stubEnv("DISCORD_PROJECT_COMMAND_ENABLED", "true");
  vi.stubEnv("DISCORD_PROJECT_WRITE_ENABLED", "true");
  mocks.user.mockResolvedValue({ id: "user-1" });
  mocks.communityId.mockResolvedValue("community-1");
  mocks.community.mockResolvedValue({ discordGuildId: GUILD, status: "ACTIVE" });
  mocks.list.mockResolvedValue([project]);
  mocks.get.mockResolvedValue({ ...project, participants: [], pending: [] });
  mocks.create.mockResolvedValue({ ok: true, projectId: "project-new" });
  mocks.apply.mockResolvedValue({ ok: true });
  mocks.withdraw.mockResolvedValue({ ok: true });
  mocks.decide.mockResolvedValue({ ok: true });
  mocks.edit.mockResolvedValue({ ok: true, data: { messageId: "message-1" } });
});
afterEach(() => vi.unstubAllEnvs());

describe("/projet relié aux projets à organisateur", () => {
  it("liste et consulte les vrais Projects avec un lien vers leur fiche", async () => {
    const listed = await finish(handleSignedProjectCommand(input("liste")));
    expect(listed).toContain("Expédition");
    expect(listed).toContain("https://gamenight.test/projets/project-1");
    mocks.edit.mockClear();
    const shown = await finish(handleSignedProjectCommand(input("voir", [{ name: "projet", type: 3, value: "project-1" }])));
    expect(mocks.get).toHaveBeenCalledWith("user-1", "community-1", "project-1");
    expect(shown).toContain("Fiche: https://gamenight.test/projets/project-1");
  });

  it("crée avec la date de fin et retourne la fiche du Project", async () => {
    const out = await finish(handleSignedProjectCommand(input("creer", [
      { name: "nom", type: 3, value: "Expédition nouvelle" }, { name: "description", type: 3, value: "Construire une base ensemble" },
      { name: "fin", type: 3, value: "2026-12-20" }, { name: "heure", type: 3, value: "21:30" },
      { name: "places", type: 4, value: 10 },
    ])));
    expect(mocks.create).toHaveBeenCalledWith("user-1", "community-1", expect.objectContaining({ name: "Expédition nouvelle", maxEntries: 10 }), expect.any(Date));
    expect(out).toContain("https://gamenight.test/projets/project-new");
  });

  it("postule et se retire via le service Project, sans toucher aux CommunityTeam", async () => {
    const applied = await finish(handleSignedProjectCommand(input("rejoindre", [{ name: "projet", type: 3, value: "project-1" }])));
    expect(mocks.apply).toHaveBeenCalledWith("user-1", "community-1", "project-1", "");
    expect(applied).toContain("Candidature transmise");
    mocks.edit.mockClear();
    expect(await finish(handleSignedProjectCommand(input("quitter", [{ name: "projet", type: 3, value: "project-1" }])))).toContain("quitté le projet");
    expect(mocks.withdraw).toHaveBeenCalledWith("user-1", "community-1", "project-1");
  });

  it("refuse le contexte d'un autre serveur avant la lecture Project", async () => {
    mocks.community.mockResolvedValue({ discordGuildId: "987654321098765432", status: "ACTIVE" });
    expect(await finish(handleSignedProjectCommand(input("liste")))).toContain("Sélectionne ce serveur");
    expect(mocks.list).not.toHaveBeenCalled();
  });
});
