import { describe, expect, it, vi } from "vitest";
import { addSpan, discordOnlyMinutes, gameNameKey, isDiscordVoicePartyEnabled, mergeSpans } from "./discord-play-rules";
import { createPlayTracker } from "./discord-play-tracker";
import { createPresenceGateway } from "./discord-presence-gateway";

const MIN = 60_000;
const G = "guild";

/** Tous les membres ont donné leur accord ; `join` = salon vocal, `play` = jeu affiché. */
function room(voice = true) {
  const tracker = createPlayTracker({ voice });
  tracker.setConsented(["a", "b", "c", "d"]);
  const join = (id: string, channel: string | null, minute = 0) => tracker.voice(G, id, channel, minute * MIN);
  const play = (id: string, games: string[], minute = 0) => tracker.presence(G, id, games, minute * MIN);
  const parties = (minute: number) => {
    tracker.flush(minute * MIN);
    return tracker.parties().map(p => ({ game: p.gameName, ids: p.discordIds, from: p.startedAt.getTime() / MIN, to: p.endedAt.getTime() / MIN }));
  };
  return { tracker, join, play, parties };
}

describe("règles du vocal (R12 / R03 hors soirée)", () => {
  it("même salon, même jeu, 2 joueurs, 15 minutes = une partie ; 14 minutes, un seul joueur ou deux salons = rien", () => {
    const short = room();
    for (const id of ["a", "b"]) { short.join(id, "v1"); short.play(id, ["Valheim"]); }
    expect(short.parties(14)).toEqual([]);
    expect(short.parties(15)).toEqual([{ game: "Valheim", ids: ["a", "b"], from: 0, to: 15 }]);

    const alone = room();
    alone.join("a", "v1"); alone.play("a", ["Valheim"]);
    alone.join("b", "v2"); alone.play("b", ["Valheim"]);
    expect(alone.parties(60)).toEqual([]);
  });

  it("les jeux joués à la suite gardent chacun leur début et leur fin", () => {
    const r = room();
    for (const id of ["a", "b"]) { r.join(id, "v1"); r.play(id, ["Valheim"]); }
    for (const id of ["a", "b"]) r.play(id, ["Portal 2"], 30);
    expect(r.parties(60)).toEqual([
      { game: "Valheim", ids: ["a", "b"], from: 0, to: 30 },
      { game: "Portal 2", ids: ["a", "b"], from: 30, to: 60 },
    ]);
  });

  it("deux groupes sur deux jeux = deux parties, même dans le même salon", () => {
    const r = room();
    for (const id of ["a", "b", "c", "d"]) { r.join(id, "v1"); r.play(id, [id < "c" ? "Valheim" : "Portal 2"]); }
    expect(r.parties(20)).toEqual([
      { game: "Valheim", ids: ["a", "b"], from: 0, to: 20 },
      { game: "Portal 2", ids: ["c", "d"], from: 0, to: 20 },
    ]);
  });

  it("chacun son jeu : « en vocal ensemble » (sans jeu), jamais une partie", () => {
    const r = room();
    r.join("a", "v1"); r.play("a", ["Valheim"]);
    r.join("b", "v1"); r.play("b", ["Portal 2"]);
    expect(r.parties(20)).toEqual([{ game: null, ids: ["a", "b"], from: 0, to: 20 }]);
  });

  it("vocal sans jeu : aucune période de jeu (donc 0 XP) et aucun souvenir", () => {
    const r = room();
    r.join("a", "v1"); r.join("b", "v1");
    expect(r.tracker.flush(60 * MIN)).toEqual([]);
    expect(r.parties(61)).toEqual([]);
  });

  it("jeu sans vocal : la période est comptée, aucune partie ; le salon AFK ne fait pas de partie", () => {
    const r = room();
    r.play("a", ["Valheim"]);
    expect(r.tracker.flush(20 * MIN)).toEqual([{ guildId: G, discordId: "a", gameName: "Valheim", from: 0, to: 20 * MIN }]);
    const afk = room();
    afk.tracker.guild(G, "afk", 0);
    for (const id of ["a", "b"]) { afk.join(id, "afk"); afk.play(id, ["Valheim"]); }
    expect(afk.parties(30)).toEqual([]);
  });

  it("interrupteur vocal éteint côté bot : aucune partie", () => {
    const r = room(false);
    for (const id of ["a", "b"]) { r.join(id, "v1"); r.play(id, ["Valheim"]); }
    expect(r.parties(30)).toEqual([]);
    expect(isDiscordVoicePartyEnabled({ DISCORD_VOICE_PARTY_ENABLED: "true", DISCORD_PRESENCE_ENABLED: "true" })).toBe(false);
  });
});

describe("suivi en mémoire", () => {
  it("sans accord : rien n'est retenu ; un retrait abandonne ce qui n'était pas encore écrit", () => {
    const r = room();
    r.tracker.presence(G, "inconnu", ["Valheim"], 0);
    r.play("a", ["Valheim"]);
    r.tracker.setConsented(["b"]);
    expect(r.tracker.flush(30 * MIN)).toEqual([]);
  });

  it("un jeu laissé ouvert s'arrête à 4 h ; une coupure ferme au dernier battement", () => {
    const r = room();
    r.play("a", ["Valheim"]);
    expect(r.tracker.flush(600 * MIN).map(s => (s.to - s.from) / MIN)).toEqual([240]);
    r.play("b", ["Valheim"], 600);
    r.tracker.gap(610 * MIN);
    expect(r.tracker.flush(700 * MIN).map(s => (s.to - s.from) / MIN)).toEqual([10]);
  });

  it("un nom écarté par un admin n'est jamais suivi", () => {
    const r = room();
    r.tracker.setIgnored(new Set([gameNameKey("Visual Studio Code")]));
    r.play("a", ["Visual Studio Code"]);
    expect(r.tracker.flush(30 * MIN)).toEqual([]);
  });

  it("noms et périodes : rapprochement sans accents ni ponctuation, union sans double compte", () => {
    expect(gameNameKey("Pokémon™: Écarlate")).toBe("pokemon ecarlate");
    expect(mergeSpans([[10, 20], [0, 10], [30, 40]])).toEqual([[0, 20], [30, 40]]);
    expect(discordOnlyMinutes(addSpan([], 0, 90), [[30, 60]])).toBe(60);
  });
});

describe("passerelle de présence (Discord simulé)", () => {
  it("ne retient que le nom des jeux « joue à », demande les intents attendus, n'envoie jamais de commande vocale", async () => {
    const listeners: Record<string, (event: { data?: unknown; code?: number }) => void> = {};
    const sent: { op: number; d: { intents?: number } }[] = [];
    const seen: unknown[] = [];
    const fatal: number[] = [];
    const log = vi.spyOn(console, "log");
    const gateway = createPresenceGateway({
      token: "test", voice: true,
      fetchGatewayUrl: async () => "wss://gateway.discord.gg",
      createSocket: () => ({
        addEventListener: (type, listener) => { listeners[type] = listener; },
        send: data => sent.push(JSON.parse(data)),
        close: () => {},
      }),
      events: {
        onGuild: () => {}, onVoice: () => {}, onGap: () => {},
        onPresence: (...args) => seen.push(args.slice(0, 3)),
        onFatal: code => fatal.push(code),
      },
    });
    await gateway.start();
    const receive = (packet: object) => listeners.message({ data: JSON.stringify(packet) });
    receive({ op: 10, d: { heartbeat_interval: 45_000 } });
    receive({ op: 0, t: "PRESENCE_UPDATE", d: {
      guild_id: G, user: { id: "a" }, status: "dnd",
      activities: [
        { type: 4, name: "Custom Status", state: "secret" },
        { type: 2, name: "Spotify", details: "titre" },
        { type: 0, name: "Valheim", details: "Dans la forêt", state: "Seul" },
      ],
    } });
    expect(seen).toEqual([[G, "a", ["Valheim"]]]);
    expect(sent.filter(p => p.op === 2).map(p => p.d.intents)).toEqual([1 | 128 | 256]);
    expect(sent.map(p => p.op).filter(op => op === 4)).toEqual([]);
    // Intent privilégié non coché : arrêt définitif de CETTE connexion.
    listeners.close({ code: 4014 });
    expect(fatal).toEqual([4014]);
    expect(log).not.toHaveBeenCalled();
    gateway.stop();
  });
});
