import { afterEach, describe, expect, it, vi } from "vitest";

import {
  applyTeamSpacePlan,
  archivedChannelName,
  computeTeamSpaceNames,
  stripArchivePrefix,
  teamSpaceCategoryId,
  planTeamSpace,
  countActiveSpaces,
  teamSpaceLimit,
  DEFAULT_MAX_SPACES_PER_COMMUNITY,
  MAX_SPACES_PER_COMMUNITY_LIMIT,
  CAPACITY_WARNING_RATIO,
  resolveSpaceChannelId,
  resolveSpaceVoiceChannelId,
  sanitizeChannelName,
  spaceCaptain,
  spaceChannelName,
  legacySpaceChannelName,
  legacySpaceVoiceChannelName,
  spaceKey,
  spaceVoiceChannelName,
  CHANNEL_TYPE_VOICE,
  GUILD_CHANNEL_LIMIT,
  VIEW_CHANNEL,
  TEXT_CHANNEL_ALLOW,
  VOICE_CHANNEL_ALLOW,
  type TeamSpaceClient,
  type TeamSpaceInput,
} from "./discord-team-spaces";

const member = (userId: string, discordId: string) => ({ userId, discordId });
const members = [member("user-2", "100000000000000002"), member("user-1", "100000000000000001")];

const team = (over: Partial<TeamSpaceInput["team"]> = {}): TeamSpaceInput["team"] => ({
  id: "team_1",
  name: "Aventure Minecraft",
  communityId: "community-1",
  createdById: "user-1",
  members,
  ...over,
});

const input = (over: Partial<TeamSpaceInput> = {}): TeamSpaceInput => ({
  team: team(),
  existing: { channels: [], roles: [] },
  managedSpaces: [],
  ...over,
});

const client = (): TeamSpaceClient => {
  let created = 0;
  return {
    createChannel: vi.fn(async (channel: { type: number }) => ({ id: `new-${channel.type}-${++created}` })),
    editChannel: vi.fn(async () => ({ ok: true })),
  };
};

const fn = (value: unknown) => value as ReturnType<typeof vi.fn>;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("identité des espaces", () => {
  it("nomme les salons d'après l'équipe seule, sans identifiant", () => {
    expect(sanitizeChannelName("Aventure  Minecraft — Éco")).toBe("aventure-minecraft-eco");
    expect(spaceChannelName({ name: "Projet Melah" })).toBe("projet-melah");
    expect(spaceVoiceChannelName({ name: "Projet Melah" })).toBe("🔊 Projet Melah");
    expect(spaceKey("team_1")).toBe("gn-team-team_1");
  });

  it("ne résout un salon que par lien persisté ou ancien nom exact (avec identifiant) de l’équipe", () => {
    const historical = input({
      existing: {
        channels: [
          { id: "chan-historical", name: "aventure-minecraft", type: 0 },
          { id: "chan-other", name: legacySpaceChannelName({ id: "team_9", name: "Aventure Minecraft" }), type: 0 },
        ],
        roles: [],
      },
    });
    // Ni un salon au nom proche, ni celui d'une autre équipe, ni un salon qui porte le nouveau nom (sans identifiant).
    expect(resolveSpaceChannelId(input({ existing: { channels: [{ id: "chan-same-name", name: spaceChannelName(team()), type: 0 }], roles: [] } }))).toBeNull();
    expect(resolveSpaceChannelId(historical)).toBeNull();
    expect(resolveSpaceVoiceChannelId(historical)).toBeNull();

    const linked = input({
      existing: {
        channels: [
          { id: "chan-linked", name: "n-importe-quoi", type: 0 },
          { id: "voice-linked", name: "n-importe-quoi", type: 2 },
        ],
        roles: [],
      },
      managedSpaces: [{ teamId: "team_1", channelId: "chan-linked", voiceChannelId: "voice-linked" }],
    });
    expect(resolveSpaceChannelId(linked)).toBe("chan-linked");
    expect(resolveSpaceVoiceChannelId(linked)).toBe("voice-linked");

    const named = input({
      existing: {
        channels: [
          { id: "chan-exact", name: legacySpaceChannelName(team()), type: 0 },
          { id: "voice-exact", name: legacySpaceVoiceChannelName(team()), type: 2 },
        ],
        roles: [],
      },
    });
    expect(resolveSpaceChannelId(named)).toBe("chan-exact");
    expect(resolveSpaceVoiceChannelId(named)).toBe("voice-exact");
  });

  it("ne confond jamais un salon textuel avec le vocal du même nom", () => {
    const plan = planTeamSpace(
      input({
        existing: {
          channels: [{ id: "chan-trompeur", name: spaceVoiceChannelName(team()), type: 0 }],
          roles: [],
        },
      })
    );
    expect(plan.status).toBe("planned");
    if (plan.status !== "planned") return;
    expect(plan.steps.filter((step) => step.kind === "channel" && step.channelType === CHANNEL_TYPE_VOICE)[0]).toMatchObject({
      action: "create",
    });
  });
});

describe("archivage ciblé", () => {
  it("archive uniquement les DEUX salons liés à CETTE équipe", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    const fake = client();
    const plan = planTeamSpace(
      input({
        team: team({ members: [] }),
        existing: {
          channels: [
            { id: "chan-team1", name: "espace-archive", type: 0 },
            { id: "voice-team1", name: "vocal-archive", type: 2 },
            { id: "chan-team2", name: "aventure-minecraft-team_2", type: 0 },
          ],
          roles: [],
        },
        managedSpaces: [
          { teamId: "team_1", channelId: "chan-team1", voiceChannelId: "voice-team1", archived: false },
          { teamId: "team_2", channelId: "chan-team2", archived: false },
        ],
      })
    );
    expect(plan.status).toBe("planned");
    if (plan.status !== "planned") return;
    const channels = plan.steps.filter((step) => step.kind === "channel");
    expect(channels).toMatchObject([
      { action: "archive", channelType: 0, targetId: "chan-team1" },
      { action: "archive", channelType: 2, targetId: "voice-team1" },
    ]);

    const result = await applyTeamSpacePlan(plan, fake);
    expect(result.status).toBe("applied");
    expect(fake.editChannel).toHaveBeenCalledTimes(2);
    expect(fake.editChannel).toHaveBeenCalledWith({
      id: "chan-team1",
      name: expect.stringContaining("archive-"),
      reason: "gn-team-archive",
    });
    expect(fake.editChannel).toHaveBeenCalledWith({
      id: "voice-team1",
      name: expect.stringContaining("archive-"),
      reason: "gn-team-archive",
    });
    // Jamais l'identifiant d'équipe comme cible, jamais le salon de l'autre équipe.
    const targets = fn(fake.editChannel).mock.calls.map((call) => (call[0] as { id: string }).id);
    expect(targets).toEqual(["chan-team1", "voice-team1"]);
    expect(targets).not.toContain("team_1");
    expect(JSON.stringify(fn(fake.editChannel).mock.calls)).not.toContain("chan-team2");
    expect(fn(fake.createChannel)).not.toHaveBeenCalled();
  });

  it("refuse d’archiver sans identifiant vérifié au lieu de deviner", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    const fake = client();
    const plan = planTeamSpace(
      input({
        team: team({ members: [] }),
        existing: { channels: [{ id: "chan-historical", name: "aventure-minecraft", type: 0 }], roles: [] },
      })
    );
    expect(plan).toEqual({ status: "ineligible", reason: "unmanaged" });
    await applyTeamSpacePlan(plan, fake);
    expect(fake.editChannel).not.toHaveBeenCalled();
    expect(fake.createChannel).not.toHaveBeenCalled();
  });

  it("refuse aussi quand le lien pointe vers un salon disparu", () => {
    const plan = planTeamSpace(
      input({
        team: team({ members: [] }),
        existing: { channels: [], roles: [] },
        managedSpaces: [{ teamId: "team_1", channelId: "chan-gone" }],
      })
    );
    expect(plan).toEqual({ status: "ineligible", reason: "unmanaged" });
  });

  it("réactive les deux salons vérifiés quand l’équipe retrouve des membres", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    const fake = client();
    const plan = planTeamSpace(
      input({
        previousArchived: true,
        existing: {
          channels: [
            { id: "chan-team1", name: "archive-aventure-team_1", type: 0 },
            { id: "voice-team1", name: "archive-vocal-aventure-team_1", type: 2 },
          ],
          roles: [],
        },
        managedSpaces: [{ teamId: "team_1", channelId: "chan-team1", voiceChannelId: "voice-team1", archived: true }],
      })
    );
    expect(plan.status).toBe("planned");
    if (plan.status !== "planned") return;
    expect(plan.steps.filter((step) => step.kind === "channel")).toMatchObject([
      { action: "restore", channelType: 0, targetId: "chan-team1" },
      { action: "restore", channelType: 2, targetId: "voice-team1" },
    ]);
    await applyTeamSpacePlan(plan, fake);
    expect(fake.editChannel).toHaveBeenCalledWith({ id: "chan-team1", name: plan.channelName, reason: "gn-team-restore" });
    expect(fake.editChannel).toHaveBeenCalledWith({ id: "voice-team1", name: plan.voiceChannelName, reason: "gn-team-restore" });
  });
});

describe("capitaine, membres et permissions", () => {
  it("prend le capitaine officiel (captainId ?? createdById, membre actif), jamais le premier de la liste", () => {
    expect(spaceCaptain(team())?.userId).toBe("user-1");
    // Passation (#370) : captainId prime sur createdById, qui n'est jamais réécrit.
    expect(spaceCaptain(team({ captainId: "user-2" }))?.userId).toBe("user-2");
    // Capitaine configuré absent des membres actifs : plus ancien membre actif (règle de community-teams.ts).
    expect(spaceCaptain(team({ createdById: "user-absent" }))?.userId).toBe(team().members[0].userId);
    const plan = planTeamSpace(input({ previousMemberDiscordIds: ["100000000000000077"] }));
    expect(plan.status).toBe("planned");
    if (plan.status !== "planned") return;
    expect(plan.captainDiscordId).toBe("100000000000000001");
    const sync = plan.steps.find((step) => step.kind === "members");
    expect(sync).toMatchObject({ members: ["100000000000000002", "100000000000000001"], departed: ["100000000000000077"] });
  });

  it("rôle sans permission, deux salons privés, quota par communauté", () => {
    const plan = planTeamSpace(input());
    expect(plan.status).toBe("planned");
    if (plan.status !== "planned") return;
    expect(plan.rolePermissions).toBe("0");
    // @everyone ne voit rien ; chaque membre reçoit le strict nécessaire, sans rôle d'équipe.
    expect(plan.textOverwrites).toEqual([
      { target: "everyone", deny: VIEW_CHANNEL },
      { target: "member", userId: "100000000000000002", allow: TEXT_CHANNEL_ALLOW },
      { target: "member", userId: "100000000000000001", allow: TEXT_CHANNEL_ALLOW },
    ]);
    expect(plan.voiceOverwrites).toEqual([
      { target: "everyone", deny: VIEW_CHANNEL },
      { target: "member", userId: "100000000000000002", allow: VOICE_CHANNEL_ALLOW },
      { target: "member", userId: "100000000000000001", allow: VOICE_CHANNEL_ALLOW },
    ]);
    // Aucune permission d'administration (bit 3 = 8) ni de gestion du serveur dans les deux salons.
    for (const allow of [TEXT_CHANNEL_ALLOW, VOICE_CHANNEL_ALLOW]) {
      expect(Number(allow) & 8).toBe(0);
      expect(Number(allow) & 32).toBe(0);
    }
    // Le vocal autorise connexion et parole ; le texte non.
    expect(Number(VOICE_CHANNEL_ALLOW) & Number(1024)).toBe(1024);
    expect(Number(VOICE_CHANNEL_ALLOW) & 1048576).toBe(1048576);
    expect(Number(VOICE_CHANNEL_ALLOW) & 2097152).toBe(2097152);
    expect(Number(TEXT_CHANNEL_ALLOW) & 1048576).toBe(0);
    // Les deux salons sont planifiés avec les mêmes overwrites privés.
    const channels = plan.steps.filter((step) => step.kind === "channel");
    expect(channels.map((step) => step.kind === "channel" && step.channelType)).toEqual([0, 2]);
    expect(
      planTeamSpace(
        input({
          managedSpaces: ["1", "2", "3", "4", "5"].map((n) => ({ teamId: `t${n}`, channelId: `c${n}` })),
          limits: { maxSpacesPerCommunity: 5 },
        })
      )
    ).toEqual({ status: "ineligible", reason: "quota" });
  });

  describe("quota des espaces actifs", () => {
    const spaces = (count: number, over: Partial<{ archived: boolean; deletedAt: Date | null }> = {}) =>
      Array.from({ length: count }, (_, n) => ({ teamId: `t${n}`, channelId: `c${n}`, ...over }));

    it("défaut relevé à 20, plafond dur inchangé, et compatible avec la limite de 500 salons", () => {
      expect(DEFAULT_MAX_SPACES_PER_COMMUNITY).toBe(20);
      expect(teamSpaceLimit({} as NodeJS.ProcessEnv)).toBe(20);
      expect(teamSpaceLimit({ DISCORD_TEAM_SPACES_MAX_PER_COMMUNITY: "abc" } as unknown as NodeJS.ProcessEnv)).toBe(20);
      expect(teamSpaceLimit({ DISCORD_TEAM_SPACES_MAX_PER_COMMUNITY: "9999" } as unknown as NodeJS.ProcessEnv)).toBe(MAX_SPACES_PER_COMMUNITY_LIMIT);
      // 2 salons par équipe : le défaut reste très en dessous de l'alerte à 80 % des 500 salons.
      expect(DEFAULT_MAX_SPACES_PER_COMMUNITY * 2).toBeLessThan(GUILD_CHANNEL_LIMIT * CAPACITY_WARNING_RATIO);
    });

    it("atteint : refuse la 21e équipe ; non atteint : planifie", () => {
      expect(planTeamSpace(input({ managedSpaces: spaces(20) }))).toEqual({ status: "ineligible", reason: "quota" });
      expect(planTeamSpace(input({ managedSpaces: spaces(19) })).status).toBe("planned");
    });

    it("les espaces archivés ou supprimés ne comptent plus", () => {
      expect(countActiveSpaces([...spaces(3), ...spaces(2, { archived: true }), ...spaces(2, { deletedAt: new Date(0) })])).toBe(3);
      expect(planTeamSpace(input({ managedSpaces: spaces(20, { archived: true }) })).status).toBe("planned");
      expect(planTeamSpace(input({ managedSpaces: spaces(20, { deletedAt: new Date(0), archived: true }) })).status).toBe("planned");
      // 19 actifs + 10 archivés + 10 supprimés : il reste une place.
      expect(
        planTeamSpace(input({ managedSpaces: [...spaces(19), ...spaces(10, { archived: true }), ...spaces(10, { deletedAt: new Date(0) })] })).status
      ).toBe("planned");
    });
  });

  it("refuse les membres invalides et une équipe désactivée", () => {
    expect(planTeamSpace(input({ team: team({ members: [member("u", "pas-un-id")] }) }))).toEqual({
      status: "ineligible",
      reason: "invalid_members",
    });
    expect(planTeamSpace(input({ team: team({ active: false }) }))).toEqual({ status: "ineligible", reason: "team_disabled" });
  });
});

describe("capacité Discord", () => {
  const channels = (count: number) =>
    Array.from({ length: count }, (_, index) => ({ id: `chan-${index}`, name: `salon-${index}`, type: 0 }));

  it("refuse explicitement quand les limites officielles du serveur sont atteintes", () => {
    expect(planTeamSpace(input({ existing: { channels: channels(GUILD_CHANNEL_LIMIT), roles: [] } }))).toEqual({
      status: "ineligible",
      reason: "capacity",
    });
    // Plus aucun rôle d'équipe n'est créé : 250 rôles existants ne bloquent pas.
    expect(
      planTeamSpace(
        input({
          existing: {
            channels: [],
            roles: Array.from({ length: 250 }, (_, index) => ({ id: `role-${index}`, name: `R${index}` })),
          },
        })
      ).status
    ).toBe("planned");
  });

  it("signale un seuil d’alerte à 80 % sans bloquer le provisionnement", () => {
    const plan = planTeamSpace(input({ existing: { channels: channels(398), roles: [] } }));
    expect(plan.status).toBe("planned");
    if (plan.status !== "planned") return;
    // 398 + 2 salons = 400 / 500 = 80 %.
    expect(plan.capacityWarning).toBe(true);
    const quiet = planTeamSpace(input({ existing: { channels: channels(10), roles: [] } }));
    expect(quiet.status === "planned" && quiet.capacityWarning).toBe(false);
  });

  it("ne consomme aucune capacité pour un archivage (renommage seul)", () => {
    const plan = planTeamSpace(
      input({
        team: team({ members: [] }),
        existing: {
          channels: [
            ...channels(GUILD_CHANNEL_LIMIT - 2),
            { id: "chan-team1", name: "espace", type: 0 },
          ],
          roles: [],
        },
        managedSpaces: [{ teamId: "team_1", channelId: "chan-team1", archived: false }],
      })
    );
    expect(plan.status).toBe("planned");
  });
});

describe("application", () => {
  it("ne fait rien tant que le flag est fermé", async () => {
    const fake = client();
    const result = await applyTeamSpacePlan(planTeamSpace(input()), fake, {} as NodeJS.ProcessEnv);
    expect(result).toEqual({ status: "disabled", steps: [] });
    expect(fake.createChannel).not.toHaveBeenCalled();
  });

  it("crée le salon textuel ET le salon vocal avec le flag ouvert, sans rôle", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    const fake = client();
    const plan = planTeamSpace(input());
    const result = await applyTeamSpacePlan(plan, fake);
    expect(result.status).toBe("applied");
    expect(fake.createChannel).toHaveBeenNthCalledWith(1, {
      name: spaceChannelName(team()),
      type: 0,
      overwrites: plan.status === "planned" ? plan.textOverwrites : [],
      reason: "gn-team-space",
    });
    expect(fake.createChannel).toHaveBeenNthCalledWith(2, {
      name: spaceVoiceChannelName(team()),
      type: 2,
      overwrites: plan.status === "planned" ? plan.voiceOverwrites : [],
      reason: "gn-team-space",
    });
    expect(result.voiceChannelId).toBe("new-2-2");
  });

  it("échoue proprement sans salon orphelin si le premier salon échoue", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    const fake = client();
    fn(fake.createChannel).mockRejectedValue(new Error("missing_permissions"));
    const result = await applyTeamSpacePlan(planTeamSpace(input()), fake);
    expect(result.status).toBe("partial");
    expect(result.steps).toEqual([
      expect.objectContaining({ kind: "channel", status: "failed", detail: "missing_permissions" }),
      expect.objectContaining({ kind: "channel", status: "skipped" }),
      expect.objectContaining({ kind: "members", status: "skipped" }),
    ]);
  });

  it("ne crée pas le vocal si le textuel échoue, et n’ajoute aucun accès", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    const fake = client();
    fn(fake.createChannel).mockRejectedValue(new Error("missing_manage_channels"));
    const result = await applyTeamSpacePlan(planTeamSpace(input()), fake);
    expect(result.status).toBe("partial");
    expect(fake.createChannel).toHaveBeenCalledTimes(1);
    expect(result.steps).toEqual([
      expect.objectContaining({ kind: "channel", status: "failed" }),
      expect.objectContaining({ kind: "channel", status: "skipped", detail: "text_failed" }),
      expect.objectContaining({ kind: "members", status: "skipped" }),
    ]);
  });

  it("crée seulement le vocal manquant d’un lien antérieur à l’option A", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    const fake = client();
    const plan = planTeamSpace(
      input({
        existing: {
          channels: [{ id: "chan-1", name: "peu-importe", type: 0 }],
          roles: [{ id: "role-1", name: "GN · Aventure Minecraft" }],
        },
        managedSpaces: [{ teamId: "team_1", channelId: "chan-1", roleId: "role-1" }],
      })
    );
    expect(plan.status).toBe("planned");
    if (plan.status !== "planned") return;
    expect(plan.steps.filter((step) => step.kind === "channel")).toMatchObject([
      { action: "reuse", channelType: 0, targetId: "chan-1" },
      { action: "create", channelType: 2 },
    ]);
    const result = await applyTeamSpacePlan(plan, fake);
    expect(result.status).toBe("applied");
    expect(fake.createChannel).toHaveBeenCalledTimes(1);
    expect(fn(fake.createChannel).mock.calls[0][0]).toMatchObject({ type: 2 });
  });

  it("est idempotent quand le lien et les deux salons existent", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    const fake = client();
    const plan = planTeamSpace(
      input({
        existing: {
          channels: [
            { id: "chan-1", name: "peu-importe", type: 0 },
            { id: "voice-1", name: "peu-importe", type: 2 },
          ],
          roles: [{ id: "role-1", name: "GN · Aventure Minecraft" }],
        },
        managedSpaces: [{ teamId: "team_1", channelId: "chan-1", voiceChannelId: "voice-1", roleId: "role-1" }],
      })
    );
    const result = await applyTeamSpacePlan(plan, fake);
    expect(result.status).toBe("applied");
    expect(fake.createChannel).not.toHaveBeenCalled();
  });
});

const CATEGORY = "300000000000000009";

describe("noms des salons d'équipe (nom de l'équipe seul)", () => {
  it("texte = slug Discord, vocal = nom tel quel préfixé, sans identifiant ni préfixe ajouté", () => {
    expect(computeTeamSpaceNames("Projet Melah")).toEqual({ channelName: "projet-melah", voiceChannelName: "🔊 Projet Melah", suffix: 1 });
    expect(computeTeamSpaceNames("Melah").channelName).toBe("melah");
  });

  it("retire accents, espaces multiples et caractères non autorisés du slug, garde le nom du vocal", () => {
    const names = computeTeamSpaceNames("  Les  Épées d'Or !! (été) ");
    expect(names.channelName).toBe("les-epees-d-or-ete");
    expect(names.voiceChannelName).toBe("🔊 Les Épées d'Or !! (été)");
  });

  it("borne les deux noms à 100 caractères, suffixe compris", () => {
    const long = "x".repeat(300);
    const first = computeTeamSpaceNames(long);
    expect(first.channelName).toHaveLength(100);
    expect(Array.from(first.voiceChannelName).length).toBeLessThanOrEqual(100);
    const second = computeTeamSpaceNames(long, [first.channelName]);
    expect(second.channelName).toHaveLength(100);
    expect(second.channelName.endsWith("-2")).toBe(true);
    expect(Array.from(second.voiceChannelName).length).toBeLessThanOrEqual(100);
    expect(second.voiceChannelName.endsWith(" 2")).toBe(true);
    // Un emoji n'est jamais coupé en deux par la troncature.
    const emojis = computeTeamSpaceNames("🎮".repeat(150));
    expect(Array.from(emojis.voiceChannelName).length).toBeLessThanOrEqual(100);
    expect(emojis.voiceChannelName).not.toContain("�");
  });

  it("n'ajoute un suffixe qu'en cas de doublon : -2, -3 au texte, même numéro au vocal", () => {
    expect(computeTeamSpaceNames("Projet Melah", ["autre-equipe"]).suffix).toBe(1);
    expect(computeTeamSpaceNames("Projet Melah", ["projet-melah"])).toEqual({
      channelName: "projet-melah-2",
      voiceChannelName: "🔊 Projet Melah 2",
      suffix: 2,
    });
    expect(computeTeamSpaceNames("Projet Melah", ["projet-melah", "projet-melah-2"])).toMatchObject({
      channelName: "projet-melah-3",
      voiceChannelName: "🔊 Projet Melah 3",
    });
  });

  it("repli sûr quand le nom est vide après nettoyage", () => {
    expect(computeTeamSpaceNames("🎮🎮").channelName).toBe("equipe");
    expect(computeTeamSpaceNames("🎮🎮").voiceChannelName).toBe("🔊 🎮🎮");
    expect(computeTeamSpaceNames("   ")).toMatchObject({ channelName: "equipe", voiceChannelName: "🔊 Équipe" });
    expect(computeTeamSpaceNames("???", ["equipe"]).channelName).toBe("equipe-2");
  });

  it("une équipe dont le nom est court reste éligible (plus d'identifiant dans le nom)", () => {
    const plan = planTeamSpace(input({ team: team({ name: "Go" }) }));
    expect(plan.status).toBe("planned");
    if (plan.status !== "planned") return;
    expect(plan.channelName).toBe("go");
  });

  it("le plan suffixe seulement face à un autre espace d'équipe ou un salon de la catégorie", () => {
    const other = { id: "chan-other-team", name: "aventure-minecraft", type: 0 };
    const withLink = planTeamSpace(
      input({ existing: { channels: [other], roles: [] }, managedSpaces: [{ teamId: "team_2", channelId: "chan-other-team" }] })
    );
    expect(withLink).toMatchObject({ status: "planned", channelName: "aventure-minecraft-2", voiceChannelName: "🔊 Aventure Minecraft 2" });
    // Un salon quelconque du même nom, hors espace d'équipe et hors catégorie : pas un doublon.
    expect(planTeamSpace(input({ existing: { channels: [other], roles: [] } }))).toMatchObject({ channelName: "aventure-minecraft" });
    const inCategory = planTeamSpace(
      input({ categoryId: CATEGORY, existing: { channels: [{ ...other, parentId: CATEGORY }], roles: [] } })
    );
    expect(inCategory).toMatchObject({ channelName: "aventure-minecraft-2" });
  });

  it("un espace archivé d'une autre équipe garde son nom en réserve (retour possible sans collision)", () => {
    const archived = { id: "chan-arch", name: "archive-aventure-minecraft", type: 0 };
    const plan = planTeamSpace(
      input({ existing: { channels: [archived], roles: [] }, managedSpaces: [{ teamId: "team_2", channelId: "chan-arch", archived: true }] })
    );
    expect(plan).toMatchObject({ channelName: "aventure-minecraft-2" });
  });

  it("idempotence : un espace déjà lié garde son nom, quel que soit le nom actuel de l'équipe", () => {
    const linked = input({
      team: team({ name: "Nom Changé Depuis" }),
      existing: {
        channels: [
          { id: "chan-linked", name: "projet-melah-2", type: 0 },
          { id: "voice-linked", name: "🔊 Projet Melah 2", type: 2 },
          { id: "chan-x", name: "nom-change-depuis", type: 0 },
        ],
        roles: [],
      },
      managedSpaces: [
        { teamId: "team_1", channelId: "chan-linked", voiceChannelId: "voice-linked" },
        { teamId: "team_2", channelId: "chan-x" },
      ],
    });
    const plan = planTeamSpace(linked);
    expect(plan).toMatchObject({ status: "planned", channelName: "projet-melah-2", voiceChannelName: "🔊 Projet Melah 2" });
    if (plan.status !== "planned") return;
    expect(plan.steps.filter((step) => step.kind === "channel").map((step) => step.kind === "channel" && step.action)).toEqual(["reuse", "reuse"]);
    // Rejouer le même plan donne le même résultat.
    expect(planTeamSpace(linked)).toEqual(plan);
  });

  it("vocal manquant : il reprend le numéro de suffixe du texte existant", () => {
    const plan = planTeamSpace(
      input({
        team: team({ name: "Projet Melah" }),
        existing: { channels: [{ id: "chan-linked", name: "projet-melah-2", type: 0 }], roles: [] },
        managedSpaces: [{ teamId: "team_1", channelId: "chan-linked" }],
      })
    );
    expect(plan).toMatchObject({ status: "planned", channelName: "projet-melah-2", voiceChannelName: "🔊 Projet Melah 2" });
  });

  it("archivage : le nom actuel est conservé, seul le préfixe archive- va et vient", () => {
    const archive = planTeamSpace(
      input({
        team: team({ name: "Nom Différent", members: [] }),
        existing: {
          channels: [
            { id: "chan-linked", name: "ancien-nom-fige", type: 0 },
            { id: "voice-linked", name: "🔊 Ancien Nom", type: 2 },
          ],
          roles: [],
        },
        managedSpaces: [{ teamId: "team_1", channelId: "chan-linked", voiceChannelId: "voice-linked" }],
      })
    );
    if (archive.status !== "planned") throw new Error("plan attendu");
    expect(archive.steps.map((step) => (step.kind === "channel" ? step.name : ""))).toEqual(["ancien-nom-fige", "🔊 Ancien Nom", ""]);
    expect(archivedChannelName("ancien-nom-fige")).toBe("archive-ancien-nom-fige");
    expect(archivedChannelName("archive-ancien-nom-fige")).toBe("archive-ancien-nom-fige");
    expect(stripArchivePrefix("archive-ancien-nom-fige")).toBe("ancien-nom-fige");
  });
});

describe("catégorie « LE HALL DES ÉQUIPES »", () => {
  it("teamSpaceCategoryId : snowflake valide seulement, absent ou invalide = null", () => {
    const env = (value?: string) => ({ DISCORD_TEAM_SPACES_CATEGORY_ID: value }) as unknown as NodeJS.ProcessEnv;
    expect(teamSpaceCategoryId(env(CATEGORY))).toBe(CATEGORY);
    expect(teamSpaceCategoryId(env(` ${CATEGORY} `))).toBe(CATEGORY);
    expect(teamSpaceCategoryId({} as NodeJS.ProcessEnv)).toBeNull();
    expect(teamSpaceCategoryId(env("le-hall"))).toBeNull();
    expect(teamSpaceCategoryId(env(""))).toBeNull();
  });

  it("les deux créations (texte ET vocal) reçoivent la catégorie, avec les overwrites complets", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    const fake = client();
    const plan = planTeamSpace(input({ categoryId: CATEGORY }));
    if (plan.status !== "planned") throw new Error("plan attendu");
    expect(plan.categoryId).toBe(CATEGORY);
    await applyTeamSpacePlan(plan, fake);
    expect(fake.createChannel).toHaveBeenNthCalledWith(1, expect.objectContaining({ type: 0, parentId: CATEGORY, overwrites: plan.textOverwrites }));
    expect(fake.createChannel).toHaveBeenNthCalledWith(2, expect.objectContaining({ type: 2, parentId: CATEGORY, overwrites: plan.voiceOverwrites }));
    // Privés : @everyone ne voit pas, seuls les membres reçoivent un accès explicite.
    for (const overwrites of [plan.textOverwrites, plan.voiceOverwrites]) {
      expect(overwrites[0]).toEqual({ target: "everyone", deny: VIEW_CHANNEL });
      expect(overwrites.slice(1).every((row) => row.target === "member")).toBe(true);
      expect(overwrites).toHaveLength(1 + members.length);
    }
  });

  it("sans catégorie ou avec une valeur invalide : aucun parentId, création inchangée", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    for (const categoryId of [undefined, null, "pas-un-identifiant"]) {
      const fake = client();
      const plan = planTeamSpace(input({ categoryId }));
      if (plan.status !== "planned") throw new Error("plan attendu");
      expect(plan.categoryId).toBeNull();
      await applyTeamSpacePlan(plan, fake);
      for (const call of fn(fake.createChannel).mock.calls) expect(call[0]).not.toHaveProperty("parentId");
    }
  });

  it("ne déplace jamais un espace existant : un espace déjà lié n'est ni recréé ni modifié", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    const fake = client();
    const plan = planTeamSpace(
      input({
        categoryId: CATEGORY,
        existing: {
          channels: [
            { id: "chan-linked", name: "aventure-minecraft", type: 0 },
            { id: "voice-linked", name: "🔊 Aventure Minecraft", type: 2 },
          ],
          roles: [],
        },
        managedSpaces: [{ teamId: "team_1", channelId: "chan-linked", voiceChannelId: "voice-linked" }],
      })
    );
    await applyTeamSpacePlan(plan, fake);
    expect(fake.createChannel).not.toHaveBeenCalled();
    expect(fake.editChannel).not.toHaveBeenCalled();
  });
});
