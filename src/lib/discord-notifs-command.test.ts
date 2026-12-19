import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  communityFindFirst: vi.fn(),
  userFindUnique: vi.fn(),
  membershipFindUnique: vi.fn(),
  setCategoryPref: vi.fn(),
  setChannelPref: vi.fn(),
  edit: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    community: { findFirst: mocks.communityFindFirst },
    user: { findUnique: mocks.userFindUnique },
    membership: { findUnique: mocks.membershipFindUnique },
  },
}));
vi.mock("@/lib/discord-rest", () => ({ editSetupResponse: mocks.edit }));
vi.mock("@/lib/notification-preferences", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/notification-preferences")>();
  return { ...actual, setOwnNotificationPreference: mocks.setCategoryPref };
});
vi.mock("@/lib/notification-channel-preferences", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/notification-channel-preferences")>();
  return { ...actual, setOwnNotificationChannelPreference: mocks.setChannelPref };
});

import {
  handleSignedNotifsCommand,
  handleSignedNotifsComponent,
  notifsComponents,
  parseNotifsCustomId,
  renderNotifsPanel,
  type NotifsPanel,
} from "@/lib/discord-notifs-command";

const APP_ID = "123456789012345678";
const GUILD_ID = "223456789012345678";
const DISCORD_ID = "323456789012345678";
const nowSeconds = () => String(Math.floor(Date.now() / 1000));

function userRow(input?: {
  silenceReminders?: boolean;
  categories?: Array<{ category: string; enabled: boolean }>;
  channels?: Array<{ category: string; channel: string; enabled: boolean }>;
}) {
  return {
    id: "user-1",
    silenceReminders: input?.silenceReminders ?? false,
    notificationPreferences: input?.categories ?? [],
    notificationChannelPreferences: input?.channels ?? [],
  };
}

function commandBody() {
  return {
    type: 2,
    id: "423456789012345678",
    application_id: APP_ID,
    token: "token-command",
    guild_id: GUILD_ID,
    member: { user: { id: DISCORD_ID } },
    data: { name: "notifs" },
  };
}

function componentBody(customId: string, token = "token-component") {
  return {
    type: 3,
    id: "523456789012345678",
    application_id: APP_ID,
    token,
    guild_id: GUILD_ID,
    member: { user: { id: DISCORD_ID } },
    data: { custom_id: customId, component_type: 2 },
  };
}

function allowContext(user: ReturnType<typeof userRow>) {
  mocks.communityFindFirst.mockResolvedValue({ id: "community-1", name: "GameNight" });
  mocks.userFindUnique.mockResolvedValue(user);
  mocks.membershipFindUnique.mockResolvedValue({ status: "ACTIVE" });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DISCORD_CLIENT_ID", APP_ID);
  vi.stubEnv("DISCORD_NOTIFS_COMMAND_ENABLED", "true");
  mocks.edit.mockResolvedValue({ ok: true });
  mocks.setCategoryPref.mockResolvedValue(undefined);
  mocks.setChannelPref.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("/notifs — interrupteur et porte d'accès", () => {
  it("flag absent ou différent de « true » : réponse privée d'attente, aucune lecture ni écriture", async () => {
    vi.stubEnv("DISCORD_NOTIFS_COMMAND_ENABLED", "");
    const output = handleSignedNotifsCommand(commandBody(), nowSeconds());
    expect(output.status).toBe(200);
    expect(output.body).toMatchObject({ type: 4, data: { flags: 64 } });
    expect(JSON.stringify(output.body)).toContain("/notifs n’est pas encore ouverte");
    expect(output.runNotifs).toBeUndefined();
    expect(mocks.communityFindFirst).not.toHaveBeenCalled();

    vi.stubEnv("DISCORD_NOTIFS_COMMAND_ENABLED", "TRUE");
    const component = handleSignedNotifsComponent(componentBody("gn:notifs:open"), nowSeconds());
    expect(component.body).toMatchObject({ type: 4, data: { flags: 64 } });
    expect(component.runNotifs).toBeUndefined();
  });

  it("refuse une interaction hors serveur, périmée ou mal formée avant toute lecture", () => {
    const withoutGuild = { ...commandBody(), guild_id: undefined };
    const noGuild = handleSignedNotifsCommand(withoutGuild, nowSeconds());
    expect(noGuild.body).toMatchObject({ type: 4, data: { flags: 64 } });
    expect(noGuild.runNotifs).toBeUndefined();

    expect(handleSignedNotifsCommand(commandBody(), "1").status).toBe(400);
    expect(handleSignedNotifsCommand({ ...commandBody(), data: { name: "autre" } }, nowSeconds()).status).toBe(400);
    expect(handleSignedNotifsComponent(componentBody("gn:notifs:inconnu"), nowSeconds()).status).toBe(400);
    expect(handleSignedNotifsComponent(componentBody("gn:notifs:channel:REWARD:DISCORD_DM"), nowSeconds()).status).toBe(400);
    expect(mocks.communityFindFirst).not.toHaveBeenCalled();
  });

  it("compte non membre : message explicite sans aucun réglage", async () => {
    mocks.communityFindFirst.mockResolvedValue(null);
    const output = handleSignedNotifsCommand(commandBody(), nowSeconds());
    expect(output.body).toEqual({ type: 5, data: { flags: 64 } });
    await output.runNotifs?.();
    expect(mocks.edit).toHaveBeenCalledTimes(1);
    const call = mocks.edit.mock.calls[0][0];
    expect(call.content).toContain("pas encore membre");
    expect(call.components).toBeUndefined();
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
  });
});

describe("/notifs — panneau privé et bascules", () => {
  it("affiche les 5 catégories réelles avec l'état écrit et des boutons basculables", async () => {
    allowContext(userRow({ categories: [{ category: "ROULETTE", enabled: false }] }));
    const output = handleSignedNotifsCommand(commandBody(), nowSeconds());
    expect(output.status).toBe(200);
    expect(output.body).toEqual({ type: 5, data: { flags: 64 } });
    await output.runNotifs?.();

    expect(mocks.edit).toHaveBeenCalledTimes(1);
    const call = mocks.edit.mock.calls[0][0];
    expect(call.token).toBe("token-command");
    expect(call.content).toContain("**Soirées** : activé ✅");
    expect(call.content).toContain("**Roulettes** : coupé ❌");
    expect(call.content).toContain("**Tournois** : activé ✅");
    expect(call.content).toContain("**Jouer maintenant** : activé ✅");
    expect(call.content).toContain("**Récompenses de pari** : activé ✅");
    expect(call.content).toContain("mêmes réglages que sur GameNight");
    const rows = call.components as Array<{ type: number; components: Array<{ label: string; custom_id: string; style: number }> }>;
    expect(rows).toHaveLength(2);
    expect(rows[0].components.map((b) => b.custom_id)).toEqual([
      "gn:notifs:cat:SESSION",
      "gn:notifs:cat:ROULETTE",
      "gn:notifs:cat:TOURNAMENT",
      "gn:notifs:cat:INSTANT_SESSION",
      "gn:notifs:cat:REWARD",
    ]);
    const roulette = rows[0].components[1];
    expect(roulette.label).toBe("Roulettes : coupé ❌");
    expect(roulette.style).toBe(2);
    expect(rows[0].components[0].label).toBe("Soirées : activé ✅");
    expect(rows[0].components[0].style).toBe(3);
    expect(rows[1].components[0]).toMatchObject({ label: "Canaux par catégorie", custom_id: "gn:notifs:view:channels" });
  });

  it("bouton catégorie : écrit la préférence du site, met à jour le message éphémère et affiche le nouvel état", async () => {
    const before = userRow({ categories: [{ category: "ROULETTE", enabled: false }] });
    const after = userRow({ categories: [{ category: "ROULETTE", enabled: true }] });
    allowContext(before);
    mocks.userFindUnique.mockReset();
    mocks.userFindUnique.mockResolvedValueOnce(before).mockResolvedValueOnce(after);

    const output = handleSignedNotifsComponent(componentBody("gn:notifs:cat:ROULETTE"), nowSeconds());
    expect(output.status).toBe(200);
    expect(output.body).toEqual({ type: 6 });
    await output.runNotifs?.();

    expect(mocks.setCategoryPref).toHaveBeenCalledWith("user-1", "ROULETTE", true);
    expect(mocks.setChannelPref).not.toHaveBeenCalled();
    expect(mocks.edit).toHaveBeenCalledTimes(1);
    const call = mocks.edit.mock.calls[0][0];
    expect(call.content).toContain("✅ Réglage enregistré.");
    expect(call.content).toContain("**Roulettes** : activé ✅");
    const rows = call.components as Array<{ components: Array<{ label: string; custom_id: string; style: number }> }>;
    expect(rows[0].components[1]).toMatchObject({ label: "Roulettes : activé ✅", style: 3 });
  });

  it("bouton canal : bascule le canal choisi et reste sur la vue des canaux", async () => {
    const before = userRow({ channels: [{ category: "SESSION", channel: "DISCORD_DM", enabled: false }] });
    const after = userRow({ channels: [{ category: "SESSION", channel: "DISCORD_DM", enabled: true }] });
    mocks.communityFindFirst.mockResolvedValue({ id: "community-1", name: "GameNight" });
    mocks.membershipFindUnique.mockResolvedValue({ status: "ACTIVE" });
    mocks.userFindUnique.mockReset();
    mocks.userFindUnique.mockResolvedValueOnce(before).mockResolvedValueOnce(after);

    const output = handleSignedNotifsComponent(
      componentBody("gn:notifs:channel:SESSION:DISCORD_DM"),
      nowSeconds()
    );
    expect(output.body).toEqual({ type: 6 });
    await output.runNotifs?.();

    expect(mocks.setChannelPref).toHaveBeenCalledWith("user-1", "SESSION", "DISCORD_DM", true);
    expect(mocks.setCategoryPref).not.toHaveBeenCalled();
    const call = mocks.edit.mock.calls[0][0];
    expect(call.content).toContain("🔔 **Tes notifications — Canaux**");
    expect(call.content).toContain("Soirées** : Dans GameNight activé ✅ · Notification push activé ✅ · Message privé Discord activé ✅ · Mention dans un salon activé ✅");
    const rows = call.components as Array<{ components: Array<{ label: string; custom_id: string; style: number }> }>;
    const sessionDm = rows.flatMap((row) => row.components).find((b) => b.custom_id === "gn:notifs:channel:SESSION:DISCORD_DM");
    expect(sessionDm).toMatchObject({ label: "Soirées · MP Discord : activé ✅", style: 3 });
    expect(rows.flatMap((row) => row.components).at(-1)).toMatchObject({
      label: "← Catégories",
      custom_id: "gn:notifs:view:categories",
    });
  });

  it("bouton « Régler mes notifications » du message d'accueil : nouvelle réponse privée (type 5)", async () => {
    allowContext(userRow());
    const output = handleSignedNotifsComponent(componentBody("gn:notifs:open"), nowSeconds());
    expect(output.status).toBe(200);
    expect(output.body).toEqual({ type: 5, data: { flags: 64 } });
    await output.runNotifs?.();
    expect(mocks.edit).toHaveBeenCalledTimes(1);
    expect(mocks.edit.mock.calls[0][0].content).toContain("🔔 **Tes notifications — GameNight**");
    expect(mocks.setCategoryPref).not.toHaveBeenCalled();
  });

  it("navigation vers les canaux sans écriture", async () => {
    allowContext(userRow());
    const output = handleSignedNotifsComponent(componentBody("gn:notifs:view:channels"), nowSeconds());
    expect(output.body).toEqual({ type: 6 });
    await output.runNotifs?.();
    expect(mocks.setCategoryPref).not.toHaveBeenCalled();
    const call = mocks.edit.mock.calls[0][0];
    expect(call.content).toContain("🔔 **Tes notifications — Canaux**");
    const rows = call.components as Array<{ components: Array<{ custom_id: string }> }>;
    expect(rows.map((row) => row.components.length)).toEqual([5, 5, 3]);
    expect(rows.flatMap((row) => row.components)).toHaveLength(13);
  });

  it("erreur d'écriture : message clair, jamais de faux « enregistré »", async () => {
    allowContext(userRow());
    mocks.setCategoryPref.mockRejectedValue(new Error("db down"));
    const output = handleSignedNotifsComponent(componentBody("gn:notifs:cat:SESSION"), nowSeconds());
    await output.runNotifs?.();
    const call = mocks.edit.mock.calls[0][0];
    expect(call.content).toContain("Impossible d’enregistrer ce réglage");
    expect(call.content).not.toContain("Réglage enregistré");
    expect(call.components).toBeUndefined();
  });
});

describe("rendu pur", () => {
  const panel: NotifsPanel = {
    categories: { SESSION: false, ROULETTE: true, TOURNAMENT: true, INSTANT_SESSION: true, REWARD: true },
    channelPreferences: [],
  };

  it("parse uniquement les custom_id connus et couverts", () => {
    expect(parseNotifsCustomId("gn:notifs:open")).toEqual({ kind: "open" });
    expect(parseNotifsCustomId("gn:notifs:view:categories")).toEqual({ kind: "view", view: "categories" });
    expect(parseNotifsCustomId("gn:notifs:cat:SESSION")).toEqual({ kind: "toggle-category", category: "SESSION" });
    expect(parseNotifsCustomId("gn:notifs:channel:ROULETTE:WEB_PUSH")).toEqual({
      kind: "toggle-channel",
      category: "ROULETTE",
      channel: "WEB_PUSH",
    });
    expect(parseNotifsCustomId("gn:notifs:channel:REWARD:WEB_PUSH")).toBeNull();
    expect(parseNotifsCustomId("gn:notifs:cat:INCONNUE")).toBeNull();
    expect(parseNotifsCustomId("gn:autre:open")).toBeNull();
  });

  it("respecte les limites Discord (5 boutons par rangée, 13 boutons canaux, texte borné)", () => {
    expect(notifsComponents(panel, "categories")).toHaveLength(2);
    for (const view of ["categories", "channels"] as const) {
      for (const row of notifsComponents(panel, view)) {
        expect(row.components.length).toBeLessThanOrEqual(5);
        for (const button of row.components) {
          expect(button.label.length).toBeLessThanOrEqual(80);
          expect(button.custom_id.length).toBeLessThanOrEqual(100);
        }
      }
      expect(renderNotifsPanel(panel, view).length).toBeLessThanOrEqual(1_900);
    }
    const channels = notifsComponents(panel, "channels").flatMap((row) => row.components);
    expect(channels).toHaveLength(13);
    expect(channels[0]).toMatchObject({ label: "Soirées · GameNight : coupé ❌", style: 2, disabled: true });
    expect(channels[1]).toMatchObject({ label: "Soirées · Push : coupé ❌", style: 2, disabled: true });
    expect(renderNotifsPanel(panel, "categories")).toContain("**Soirées** : coupé ❌");
    expect(renderNotifsPanel(panel, "channels")).toContain("Soirées** : Dans GameNight coupé ❌");
  });
});
