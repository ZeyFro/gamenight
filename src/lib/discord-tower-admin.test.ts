import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  add: vi.fn(), assign: vi.fn(), deactivate: vi.fn(), importPack: vi.fn(), list: vi.fn(),
  importTeamPack: vi.fn(), retire: vi.fn(), retireTeam: vi.fn(),
  edit: vi.fn(), error: vi.fn(), warn: vi.fn(),
}));
vi.mock("@/lib/tower-challenges", () => ({
  addSoloTowerChallengeDefinition: mocks.add,
  assignSoloTowerChallengeDefinition: mocks.assign,
  deactivateSoloTowerChallengeDefinition: mocks.deactivate,
  importSoloTowerChallengeStarterPack: mocks.importPack,
  importTeamTowerChallengeStarterPack: mocks.importTeamPack,
  listSoloTowerChallengeDefinitions: mocks.list,
  retireSoloTowerChallenge: mocks.retire,
  retireTeamTowerChallenge: mocks.retireTeam,
}));
vi.mock("@/lib/discord-rest", () => ({ editSetupResponse: mocks.edit }));
vi.mock("@/lib/logger", () => ({ logger: { error: mocks.error, warn: mocks.warn } }));
import { handleSignedTowerAdminInteraction } from "./discord-tower-admin";

const app = "100000000000000001";
const guild = "100000000000000002";
const body = (permissions: string, guildId = guild) => ({
  type: 2,
  id: "100000000000000006",
  application_id: app,
  token: "simulation-token",
  guild_id: guildId,
  channel_id: "100000000000000003",
  member: { permissions, user: { id: "100000000000000004" } },
  data: { name: "tower-admin", options: [{ type: 1, name: "defis" }] },
});

beforeEach(() => {
  vi.stubEnv("DISCORD_CLIENT_ID", app);
  vi.stubEnv("TOWER_DISCORD_GUILD_ID", guild);
  for (const mock of Object.values(mocks)) mock.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("droits des commandes The Tower", () => {
  it.each(["0", "1", "2048"])("refuse les permissions Discord non administratives (%s)", permissions => {
    const response = handleSignedTowerAdminInteraction(body(permissions), String(Math.floor(Date.now() / 1000)));
    expect(response).toMatchObject({
      status: 200,
      body: {
        type: 4,
        data: {
          content: "Il faut la permission « Gérer le serveur » pour gérer le catalogue The Tower.",
          flags: 64,
          allowed_mentions: { parse: [] },
        },
      },
    });
    expect(mocks.add).not.toHaveBeenCalled();
    expect(mocks.deactivate).not.toHaveBeenCalled();
    expect(mocks.importPack).not.toHaveBeenCalled();
    expect(mocks.importTeamPack).not.toHaveBeenCalled();
    expect(mocks.retire).not.toHaveBeenCalled();
  });

  it.each(["8", "32"])("accepte uniquement le bit administrateur ou Gérer le serveur (%s)", permissions => {
    const response = handleSignedTowerAdminInteraction(body(permissions), String(Math.floor(Date.now() / 1000)));
    expect(response).toMatchObject({ status: 200, body: { type: 5, data: { flags: 64 } } });
    expect(response.runTower).toBeTypeOf("function");
    expect(mocks.add).not.toHaveBeenCalled();
  });

  it("rejette un autre serveur et un horodatage expiré", () => {
    const now = Date.now();
    expect(handleSignedTowerAdminInteraction(body("32", "100000000000000099"), String(Math.floor(now / 1000))).status).toBe(400);
    expect(handleSignedTowerAdminInteraction(body("32"), String(Math.floor((now - 301_000) / 1000))).status).toBe(400);
  });

  it("réutilise le catalogue d'équipe sans changer ses droits d'administration", async () => {
    const request = body("32");
    request.data.options[0].name = "importer-equipe";
    mocks.importTeamPack.mockResolvedValue({ status: "IMPORTED", added: 8, alreadyPresent: 0 });
    mocks.edit.mockResolvedValue({ ok: true });
    const response = handleSignedTowerAdminInteraction(request, String(Math.floor(Date.now() / 1000)));
    expect(response.status).toBe(200);
    await response.runTower?.();
    expect(mocks.importTeamPack).toHaveBeenCalledWith({ guildId: guild });
    expect(mocks.edit).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("Catalogue de famille prêt : 8") }));
  });
  it("ajouter : option facultative « jeu » (appid Steam) transmise comme jeu exigé ; option inconnue refusée", async () => {
    const now = String(Math.floor(Date.now() / 1000));
    const ajouter = (extra: { type: number; name: string; value: string | number }[]) => {
      const request = body("32") as unknown as { data: { options: { type: number; name: string; options?: unknown[] }[] } };
      request.data.options[0] = { type: 1, name: "ajouter", options: [
        { type: 3, name: "titre", value: "[TEST] Jeu exigé" }, { type: 3, name: "consigne", value: "Consigne" }, { type: 4, name: "etages", value: 1 }, ...extra,
      ] };
      return request;
    };
    mocks.add.mockResolvedValue({ status: "CREATED", id: "def", gameName: "Deadlock" });
    mocks.edit.mockResolvedValue({ ok: true });
    const response = handleSignedTowerAdminInteraction(ajouter([{ type: 4, name: "jeu", value: 1422450 }]), now);
    await response.runTower?.();
    expect(mocks.add).toHaveBeenCalledWith(expect.objectContaining({ requiredSteamAppId: 1422450, rewardFloors: 1 }));
    expect(mocks.edit).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("jeu exigé : Deadlock") }));

    mocks.add.mockResolvedValue({ status: "GAME_NOT_FOUND" });
    const missing = handleSignedTowerAdminInteraction(ajouter([{ type: 4, name: "jeu", value: 1 }]), now);
    await missing.runTower?.();
    expect(mocks.edit).toHaveBeenLastCalledWith(expect.objectContaining({ content: expect.stringContaining("Aucun jeu GameNight n’a cet appid Steam") }));

    expect(handleSignedTowerAdminInteraction(ajouter([{ type: 4, name: "autre", value: 1 }]), now).status).toBe(400);
  });

  it("attribuer : transmet le défi, le membre et l'auteur admin, réponse privée", async () => {
    const now = String(Math.floor(Date.now() / 1000));
    const request = body("32") as unknown as { data: { options: { type: number; name: string; options?: unknown[] }[] } };
    request.data.options[0] = { type: 1, name: "attribuer", options: [
      { type: 3, name: "defi", value: "cmxdefi" },
      { type: 6, name: "membre", value: "100000000000000005" },
    ] };
    mocks.assign.mockResolvedValue({ status: "ASSIGNED", attemptId: "a1", replayed: false, title: "Défi ciblé", expiresAt: Date.parse("2026-12-05T12:00:00Z") });
    mocks.edit.mockResolvedValue({ ok: true });
    const response = handleSignedTowerAdminInteraction(request, now);
    expect(response.body).toMatchObject({ type: 5, data: { flags: 64 } });
    await response.runTower?.();
    expect(mocks.assign).toHaveBeenCalledWith({
      guildId: guild, definitionId: "cmxdefi", memberId: "100000000000000005",
      adminUserId: "100000000000000004", requestKey: expect.stringMatching(/^admin-assign-[0-9]{16,20}$/),
    });
    expect(mocks.edit).toHaveBeenCalledWith(expect.objectContaining({
      content: expect.stringContaining("Défi « Défi ciblé » attribué"),
    }));

    mocks.assign.mockResolvedValue({ status: "MEMBER_BUSY", attemptId: "a2", title: "En cours" });
    await handleSignedTowerAdminInteraction(request, now).runTower?.();
    expect(mocks.edit).toHaveBeenLastCalledWith(expect.objectContaining({
      content: "Ce membre a déjà un défi solo en cours non expiré.",
    }));

    request.data.options[0].options = [{ type: 3, name: "defi", value: "cmxdefi" }];
    expect(handleSignedTowerAdminInteraction(request, now).status).toBe(400);
  });

  it.each([
    [new TypeError("private-token-cookie-email"), "TypeError"],
    [Object.assign(new Error("private-token-cookie-email"), { name: "PrivateCustomName" }), "UnknownTowerError"],
  ])("filtre l'erreur de runTower admin et conserve la réponse de secours (%s)", async (failure, category) => {
    mocks.list.mockRejectedValue(failure);
    mocks.edit.mockResolvedValue({ ok: true });
    const response = handleSignedTowerAdminInteraction(body("32"), String(Math.floor(Date.now() / 1000)));
    expect(response.body).toEqual({ type: 5, data: { flags: 64 } });
    expect(response.runTower).toBeTypeOf("function");
    await response.runTower!();
    expect(mocks.warn).toHaveBeenCalledExactlyOnceWith("discord-tower-admin", "Échec du traitement Tower.", {
      task: "runTower", errorType: category,
    });
    expect(mocks.error).not.toHaveBeenCalled();
    expect(mocks.edit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      content: "Impossible de traiter le catalogue maintenant.",
    }));
    expect(JSON.stringify(mocks.warn.mock.calls)).not.toContain("private-token-cookie-email");
    expect(JSON.stringify(mocks.warn.mock.calls)).not.toContain("PrivateCustomName");
    expect(mocks.warn.mock.calls.flat()).not.toContain(failure);
  });

});

describe("retirer-defi", () => {
  const request = (permissions: string, options: unknown[] = [{ type: 6, name: "joueur", value: "100000000000000005" }]) => {
    const value = body(permissions) as unknown as { data: { options: { type: number; name: string; options?: unknown[] }[] } };
    value.data.options[0] = { type: 1, name: "retirer-defi", options };
    return value;
  };
  const now = () => String(Math.floor(Date.now() / 1000));

  it("sans la permission : refus clair, réponse privée, aucune écriture", () => {
    const response = handleSignedTowerAdminInteraction(request("0"), now());
    expect(response.body).toMatchObject({ type: 4, data: { flags: 64, content: expect.stringContaining("Gérer le serveur") } });
    expect(response.runTower).toBeUndefined();
    expect(mocks.retire).not.toHaveBeenCalled();
  });

  it("autorisé : transmet le serveur, le joueur et l'auteur ; réponse privée", async () => {
    mocks.retire.mockResolvedValue({ status: "RETIRED" });
    mocks.edit.mockResolvedValue({ ok: true });
    const response = handleSignedTowerAdminInteraction(request("32"), now());
    expect(response.body).toMatchObject({ type: 5, data: { flags: 64 } });
    await response.runTower?.();
    expect(mocks.retire).toHaveBeenCalledWith({ guildId: guild, memberId: "100000000000000005", adminUserId: "100000000000000004" });
    expect(mocks.edit).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("retiré") }));
  });

  it("joueur sans défi en cours : message clair", async () => {
    mocks.retire.mockResolvedValue({ status: "NO_ACTIVE" });
    mocks.edit.mockResolvedValue({ ok: true });
    await handleSignedTowerAdminInteraction(request("8"), now()).runTower?.();
    expect(mocks.edit).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("aucun défi solo en cours") }));
  });

  it("equipe:true : retire le défi d'ÉQUIPE (jamais le solo), mêmes autorisations", async () => {
    mocks.retireTeam.mockResolvedValue({ status: "RETIRED_TEAM" });
    mocks.edit.mockResolvedValue({ ok: true });
    const options = [{ type: 6, name: "joueur", value: "100000000000000005" }, { type: 5, name: "equipe", value: true }];
    expect(handleSignedTowerAdminInteraction(request("0", options), now()).runTower).toBeUndefined();
    await handleSignedTowerAdminInteraction(request("32", options), now()).runTower?.();
    expect(mocks.retireTeam).toHaveBeenCalledWith({ guildId: guild, memberId: "100000000000000005", adminUserId: "100000000000000004" });
    expect(mocks.retire).not.toHaveBeenCalled();
    expect(mocks.edit).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("Défi de famille en cours retiré") }));
  });

  it("equipe:false reste le retrait solo ; equipe mal typée refusée", async () => {
    mocks.retire.mockResolvedValue({ status: "RETIRED" });
    mocks.edit.mockResolvedValue({ ok: true });
    const solo = [{ type: 6, name: "joueur", value: "100000000000000005" }, { type: 5, name: "equipe", value: false }];
    await handleSignedTowerAdminInteraction(request("32", solo), now()).runTower?.();
    expect(mocks.retire).toHaveBeenCalledTimes(1);
    expect(mocks.retireTeam).not.toHaveBeenCalled();
    const wrong = [{ type: 6, name: "joueur", value: "100000000000000005" }, { type: 3, name: "equipe", value: "oui" }];
    expect(handleSignedTowerAdminInteraction(request("32", wrong), now()).status).toBe(400);
  });

  it("options invalides (absente, mauvais type, supplémentaire) : HTTP 400, aucun appel", () => {
    expect(handleSignedTowerAdminInteraction(request("32", []), now()).status).toBe(400);
    expect(handleSignedTowerAdminInteraction(request("32", [{ type: 3, name: "joueur", value: "100000000000000005" }]), now()).status).toBe(400);
    expect(handleSignedTowerAdminInteraction(request("32", [{ type: 6, name: "joueur", value: "100000000000000005" }, { type: 3, name: "x", value: "y" }]), now()).status).toBe(400);
    expect(handleSignedTowerAdminInteraction(request("32", [{ type: 6, name: "joueur", value: "pas-un-snowflake" }]), now()).status).toBe(400);
    expect(mocks.retire).not.toHaveBeenCalled();
  });
});
