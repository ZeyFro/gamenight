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
    expect(spaceChannelName({ name: "Apex Squad" })).toBe("apex-squad");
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

  it("un salon texte au nouveau nom (sans identifiant) n'est jamais adopté ni confondu avec un vocal", () => {
    const plan = planTeamSpace(
      input({ existing: { channels: [{ id: "chan-trompeur", name: spaceChannelName(team()), type: 2 }], roles: [] } })
    );
    expect(plan.status).toBe("planned");
    if (plan.status !== "planned") return;
    expect(plan.steps.filter((step) => step.kind === "channel")).toEqual([expect.objectContaining({ action: "create", channelType: 0 })]);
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

  it("rôle sans permission, salon privé, quota par communauté", () => {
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
    // Un seul salon (texte) est planifié ; les overwrites vocaux ne servent qu'aux vocaux hérités.
    const channels = plan.steps.filter((step) => step.kind === "channel");
    expect(channels.map((step) => step.kind === "channel" && step.channelType)).toEqual([0]);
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
    const plan = planTeamSpace(input({ existing: { channels: channels(399), roles: [] } }));
    expect(plan.status).toBe("planned");
    if (plan.status !== "planned") return;
    // 399 + 1 salon = 400 / 500 = 80 %.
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

  it("crée UN SEUL salon textuel avec le flag ouvert, sans rôle ni vocal", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    const fake = client();
    const plan = planTeamSpace(input());
    const result = await applyTeamSpacePlan(plan, fake);
    expect(result.status).toBe("applied");
    expect(fake.createChannel).toHaveBeenCalledTimes(1);
    expect(fake.createChannel).toHaveBeenCalledWith({
      name: spaceChannelName(team()),
      type: 0,
      overwrites: plan.status === "planned" ? plan.textOverwrites : [],
      reason: "gn-team-space",
    });
    expect(result.channelId).toBe("new-0-1");
    expect(result.voiceChannelId).toBeUndefined();
  });

  it("échoue proprement sans salon orphelin si le premier salon échoue", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    const fake = client();
    fn(fake.createChannel).mockRejectedValue(new Error("missing_permissions"));
    const result = await applyTeamSpacePlan(planTeamSpace(input()), fake);
    expect(result.status).toBe("partial");
    expect(result.steps).toEqual([
      expect.objectContaining({ kind: "channel", status: "failed", detail: "missing_permissions" }),
      expect.objectContaining({ kind: "members", status: "skipped" }),
    ]);
  });

  it("ne crée jamais le vocal manquant d’un lien antérieur à l’option A", async () => {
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
    expect(plan.steps.filter((step) => step.kind === "channel")).toMatchObject([{ action: "reuse", channelType: 0, targetId: "chan-1" }]);
    const result = await applyTeamSpacePlan(plan, fake);
    expect(result.status).toBe("applied");
    expect(fake.createChannel).not.toHaveBeenCalled();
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

describe("noms du salon d'équipe (nom de l'équipe seul)", () => {
  it("slug Discord du nom d'équipe, sans identifiant ni préfixe ajouté", () => {
    expect(computeTeamSpaceNames("Apex Squad")).toEqual({ channelName: "apex-squad", suffix: 1 });
    expect(computeTeamSpaceNames("Projet Melah").channelName).toBe("projet-melah");
    expect(computeTeamSpaceNames("Melah").channelName).toBe("melah");
  });

  it("retire accents, espaces multiples et caractères non autorisés", () => {
    expect(computeTeamSpaceNames("  Les  Épées d'Or !! (été) ").channelName).toBe("les-epees-d-or-ete");
    expect(computeTeamSpaceNames("Ça_va ? #1").channelName).toBe("ca-va-1");
  });

  it("borne le nom à 100 caractères, suffixe compris", () => {
    const long = "x".repeat(300);
    const first = computeTeamSpaceNames(long);
    expect(first.channelName).toHaveLength(100);
    const second = computeTeamSpaceNames(long, [first.channelName]);
    expect(second.channelName).toHaveLength(100);
    expect(second.channelName.endsWith("-2")).toBe(true);
  });

  it("n'ajoute un suffixe qu'en cas de doublon : -2, -3, jamais pour le premier", () => {
    expect(computeTeamSpaceNames("Apex Squad", ["autre-equipe"]).suffix).toBe(1);
    expect(computeTeamSpaceNames("Apex Squad", ["apex-squad"])).toEqual({ channelName: "apex-squad-2", suffix: 2 });
    expect(computeTeamSpaceNames("Apex Squad", ["apex-squad", "apex-squad-2"]).channelName).toBe("apex-squad-3");
  });

  it("repli sûr `equipe` quand le nom est vide après nettoyage", () => {
    expect(computeTeamSpaceNames("🎮🎮").channelName).toBe("equipe");
    expect(computeTeamSpaceNames("   ").channelName).toBe("equipe");
    expect(computeTeamSpaceNames("???", ["equipe"]).channelName).toBe("equipe-2");
  });

  it("une équipe dont le nom est court reste éligible (plus d'identifiant dans le nom)", () => {
    const plan = planTeamSpace(input({ team: team({ name: "Go" }) }));
    expect(plan).toMatchObject({ status: "planned", channelName: "go" });
  });

  it("le plan suffixe seulement face à un autre espace d'équipe ou un salon de la catégorie", () => {
    const other = { id: "chan-other-team", name: "aventure-minecraft", type: 0 };
    const withLink = planTeamSpace(
      input({ existing: { channels: [other], roles: [] }, managedSpaces: [{ teamId: "team_2", channelId: "chan-other-team" }] })
    );
    expect(withLink).toMatchObject({ status: "planned", channelName: "aventure-minecraft-2" });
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
          { id: "chan-linked", name: "apex-squad-2", type: 0 },
          { id: "chan-x", name: "nom-change-depuis", type: 0 },
        ],
        roles: [],
      },
      managedSpaces: [
        { teamId: "team_1", channelId: "chan-linked" },
        { teamId: "team_2", channelId: "chan-x" },
      ],
    });
    const plan = planTeamSpace(linked);
    expect(plan).toMatchObject({ status: "planned", channelName: "apex-squad-2", voiceChannelName: null });
    if (plan.status !== "planned") return;
    expect(plan.steps.filter((step) => step.kind === "channel").map((step) => step.kind === "channel" && step.action)).toEqual(["reuse"]);
    expect(planTeamSpace(linked)).toEqual(plan);
  });
});

describe("aucun vocal n'est créé ; un vocal hérité reste géré", () => {
  it("le plan d'une création n'a qu'un salon texte", () => {
    const plan = planTeamSpace(input());
    if (plan.status !== "planned") throw new Error("plan attendu");
    expect(plan.steps.filter((step) => step.kind === "channel")).toEqual([
      expect.objectContaining({ action: "create", channelType: 0 }),
    ]);
    expect(plan.voiceChannelName).toBeNull();
  });

  it("un vocal supprimé à la main ou jamais lié n'est jamais recréé (lien texte seul)", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    const fake = client();
    const plan = planTeamSpace(
      input({
        existing: { channels: [{ id: "chan-1", name: "apex-squad", type: 0 }], roles: [] },
        managedSpaces: [{ teamId: "team_1", channelId: "chan-1" }],
      })
    );
    await applyTeamSpacePlan(plan, fake);
    expect(fake.createChannel).not.toHaveBeenCalled();
  });

  it("un vocal existant lié garde son nom ; archivage : préfixe archive- ajouté une fois, nom conservé", () => {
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

describe("accès : équipe de 50 membres", () => {
  const big = (count: number) =>
    Array.from({ length: count }, (_, n) => member(`user-${n}`, `1000000000000001${String(n).padStart(2, "0")}`));

  it("50 membres reçoivent 50 overwrites (+ @everyone), sous la limite Discord de 100 par salon", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    const plan = planTeamSpace(input({ team: team({ members: big(50) }) }));
    if (plan.status !== "planned") throw new Error("plan attendu");
    expect(plan.textOverwrites).toHaveLength(51);
    expect(plan.textOverwrites.filter((row) => row.target === "member")).toHaveLength(50);
    expect(plan.textOverwrites.length).toBeLessThanOrEqual(100);
    const setMemberPermission = vi.fn(async () => undefined);
    await applyTeamSpacePlan(plan, { ...client(), setMemberPermission });
    expect(setMemberPermission).toHaveBeenCalledTimes(50);
  });

  it("le plafond de gestion est de 50 membres : 51 est refusé (invalid_members)", () => {
    expect(planTeamSpace(input({ team: team({ members: big(51) }) }))).toEqual({ status: "ineligible", reason: "invalid_members" });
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

  it("le salon texte est créé dans la catégorie, avec les overwrites complets", async () => {
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    const fake = client();
    const plan = planTeamSpace(input({ categoryId: CATEGORY }));
    if (plan.status !== "planned") throw new Error("plan attendu");
    expect(plan.categoryId).toBe(CATEGORY);
    await applyTeamSpacePlan(plan, fake);
    expect(fake.createChannel).toHaveBeenCalledTimes(1);
    expect(fake.createChannel).toHaveBeenCalledWith(expect.objectContaining({ type: 0, parentId: CATEGORY, overwrites: plan.textOverwrites }));
    // Privé : @everyone ne voit pas, seuls les membres reçoivent un accès explicite.
    expect(plan.textOverwrites[0]).toEqual({ target: "everyone", deny: VIEW_CHANNEL });
    expect(plan.textOverwrites.slice(1).every((row) => row.target === "member")).toBe(true);
    expect(plan.textOverwrites).toHaveLength(1 + members.length);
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
