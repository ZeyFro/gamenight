import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { verify, edit, context, ask, create } = vi.hoisted(() => ({ verify: vi.fn(), edit: vi.fn(), context: vi.fn(), ask: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/discord-signature", () => ({ verifyDiscordSignature: verify }));
vi.mock("@/lib/discord-rest", () => ({ editSetupResponse: edit }));
vi.mock("@/lib/discord-session-commands", async (original) => ({
  ...(await original<typeof import("@/lib/discord-session-commands")>()),
  resolveSessionContext: context, createSessionFromDiscord: create,
}));
vi.mock("@/lib/assistant/service", () => ({ askAssistant: ask }));

import manifest from "../../scripts/discord-commands.json";
import { openCommands } from "../../scripts/discord-command-registration.mjs";
import { fitContent, renderAssistantReply } from "./discord-assistant-command";
import { buildHelpContent } from "./discord-community-commands";
import { handleDiscordInteraction } from "./discord-interactions";

const APP = "111111111111111111", GUILD = "222222222222222222", USER = "333333333333333333";
const now = () => String(Math.floor(Date.now() / 1000));
const send = (over: Record<string, unknown> = {}, timestamp = now()) => handleDiscordInteraction({
  signature: "sig", timestamp,
  rawBody: JSON.stringify({ type: 2, id: "444444444444444444", application_id: APP, token: "jeton", guild_id: GUILD, member: { user: { id: USER } }, data: { name: "assistant", options: [{ name: "demande", type: 3, value: "aide" }] }, ...over }),
});
const demand = (value: string) => ({ data: { name: "assistant", options: [{ name: "demande", type: 3, value }] } });
const text = (out: { body?: unknown }) => (out.body as { data: { content: string; flags: number } }).data;

beforeEach(() => {
  verify.mockReset().mockReturnValue(true);
  edit.mockReset().mockResolvedValue({ ok: true });
  context.mockReset().mockResolvedValue({ status: "OK", userId: "u1", communityId: "c1" });
  ask.mockReset().mockResolvedValue({ kind: "unknown" });
  vi.stubEnv("ASSISTANT_ENABLED", "true");
  vi.stubEnv("DISCORD_CLIENT_ID", APP);
  vi.stubEnv("DISCORD_APP_PUBLIC_KEY", "a".repeat(64));
  vi.stubEnv("VERCEL_ENV", ""); vi.stubEnv("VERCEL_URL", ""); vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
  vi.stubEnv("AUTH_URL", "https://jeux.example.test");
});
afterEach(() => vi.unstubAllEnvs());

describe("/assistant sur Discord", () => {
  it("répond à son auteur seul, avec le serveur Discord d'où vient la commande", async () => {
    const out = await send(demand("à quoi on joue ?"));
    expect(out.body).toEqual({ type: 5, data: { flags: 64 } });
    expect(ask).not.toHaveBeenCalled();
    await out.runAssistant!();
    expect(context).toHaveBeenCalledWith({ guildId: GUILD, discordId: USER });
    expect(ask).toHaveBeenCalledWith({ userId: "u1", communityId: "c1", text: "à quoi on joue ?" });
    expect(edit).toHaveBeenCalledTimes(1);
  });

  it("éteinte : le dit, sans lire la base", async () => {
    vi.stubEnv("ASSISTANT_ENABLED", "");
    const out = await send();
    expect(text(out)).toMatchObject({ flags: 64, content: expect.stringContaining("pas encore ouverte") });
    expect(out.runAssistant).toBeUndefined();
    expect(context).not.toHaveBeenCalled();
  });

  it("refuse une signature invalide, un vieil horodatage, une autre application ou un corps falsifié", async () => {
    expect((await send({}, String(Math.floor(Date.now() / 1000) - 301))).status).toBe(400);
    expect((await send({ application_id: "999999999999999999" })).status).toBe(400);
    expect((await send({ data: { name: "assistant", options: [{ name: "demande", value: { $ne: 1 } }] } })).status).toBe(400);
    expect((await send({ member: { user: { id: "1 OR 1=1" } } })).status).toBe(400);
    verify.mockReturnValue(false);
    expect((await send()).status).toBe(401);
    expect(ask).not.toHaveBeenCalled();
  });

  it("en MP ou trop long : message privé, aucun traitement", async () => {
    expect(text(await send({ guild_id: undefined, member: undefined })).content).toContain("dans le serveur");
    expect(text(await send(demand("a".repeat(301)))).content).toContain("300");
    expect(ask).not.toHaveBeenCalled();
  });

  it("non-membre ou panne : une réponse claire, jamais l'erreur brute", async () => {
    context.mockResolvedValueOnce({ status: "NOT_MEMBER" });
    await (await send()).runAssistant!();
    expect(edit.mock.calls[0][0].content).toContain("pas encore membre");
    ask.mockRejectedValueOnce(new Error("secret interne"));
    await (await send()).runAssistant!();
    expect(edit.mock.calls[1][0].content).toBe("Je n’ai pas pu répondre. Réessaie dans un instant.");
  });

  it("résume la soirée et donne un lien rempli, sans la phrase, sans créer", () => {
    const content = renderAssistantReply({
      kind: "session", game: "Jeu *_x_*", guests: ["Paul", "[clic](https://pirate.test)"],
      draft: { gameId: "g1", date: "2026-11-27", time: "21:00", guestIds: ["a", "b"], notes: [], questions: [{ kind: "guest", text: "Plusieurs joueurs correspondent à « max ». Qui invites-tu ?", choices: [{ label: "Max", guestId: "m1" }, { label: "Maxime", guestId: "m2" }] }] },
    }, "c1");
    expect(content).toContain("rien n’est encore créé");
    expect(content).toContain("Max · Maxime");
    expect(content).toContain("Jeu \\*\\_x\\_\\*");
    expect(content).not.toContain("[clic](");
    expect(content).toContain("<https://jeux.example.test/assistant?soiree=1&jeu=g1&date=2026-11-27&heure=21%3A00&avec=a%2Cb&serveur=c1>");
  });

  it("raccourcit sans jamais couper le lien", () => {
    const link = "Corriger et confirmer : <https://jeux.example.test/assistant?soiree=1>";
    const fitted = fitContent(`${"x".repeat(5000)}\n${link}`);
    expect(fitted.length).toBeLessThanOrEqual(1900);
    expect(fitted.endsWith(link)).toBe(true);
  });
});

describe("enregistrement de /assistant", () => {
  const names = (env: Record<string, string | undefined>) => openCommands(manifest, env).map(({ name }: { name: string }) => name);
  it("n'est envoyée à Discord et annoncée dans /aide que si l'interrupteur vaut true", () => {
    for (const value of [undefined, "", "false", "TRUE", "1"]) expect(names({ ASSISTANT_ENABLED: value })).not.toContain("assistant");
    expect(names({ ASSISTANT_ENABLED: "true" })).toHaveLength(manifest.length);
    expect(names({})).toHaveLength(manifest.length - 1);
    expect(buildHelpContent({} as NodeJS.ProcessEnv)).not.toContain("/assistant");
    expect(buildHelpContent({ ASSISTANT_ENABLED: "true" } as unknown as NodeJS.ProcessEnv)).toContain("/assistant");
  });
});

describe("/assistant creer: Oui (R10 : créer une soirée depuis Discord)", () => {
  const draft = { gameId: "g1", date: "2027-02-05", time: "21:00", guestIds: ["u2"], questions: [], notes: [] };
  const reply = (over: Record<string, unknown> = {}) => ({ kind: "session", draft: { ...draft, ...over }, game: "Valheim", guests: ["Paul"] });
  const withCreate = (value = true) => ({ data: { name: "assistant", options: [{ name: "demande", type: 3, value: "soirée Valheim vendredi 21h avec Paul" }, { name: "creer", type: 5, value }] } });
  const run = async (over = withCreate()) => { await (await send(over)).runAssistant!(); return edit.mock.calls.at(-1)![0].content as string; };
  beforeEach(() => {
    vi.stubEnv("DISCORD_SESSION_WRITE_ENABLED", "true");
    ask.mockResolvedValue(reply());
    create.mockReset().mockResolvedValue({ status: "CREATED", sessionId: "s1", date: new Date("2027-02-05T21:00:00Z"), game: "Valheim" });
  });

  it("crée la soirée comprise, avec le jeu et les invités", async () => {
    const content = await run();
    expect(create).toHaveBeenCalledWith({ userId: "u1", communityId: "c1", gameQuery: "", gameId: "g1", guestIds: ["u2"], dateStr: "2027-02-05", timeStr: "21:00", places: null, interactionId: expect.any(String) });
    expect(content).toContain("Soirée créée");
    expect(content).toContain("Paul");
  });

  it.each([
    ["sans date", { date: null }],
    ["sans heure", { time: null }],
    ["une question reste", { questions: [{ kind: "guest", text: "Quel Paul ?", choices: [] }] }],
    ["une remarque reste", { notes: ["Je ne trouve pas « Paul » parmi les joueurs de ton serveur."] }],
  ])("au moindre doute (%s) rien n’est créé", async (_name, over) => {
    ask.mockResolvedValue(reply(over));
    expect(await run()).toContain("je n’ai rien créé");
    expect(create).not.toHaveBeenCalled();
  });

  it("sans l’option, ou avec « Non », reste en lecture seule", async () => {
    expect(await run(withCreate(false))).toContain("rien n’est encore créé");
    expect(create).not.toHaveBeenCalled();
  });

  it("écriture Discord fermée : rien n’est créé, le lien reste donné", async () => {
    vi.stubEnv("DISCORD_SESSION_WRITE_ENABLED", "");
    const content = await run();
    expect(content).toContain("pas encore ouvert");
    expect(content).toContain("/assistant?");
    expect(create).not.toHaveBeenCalled();
  });
});
