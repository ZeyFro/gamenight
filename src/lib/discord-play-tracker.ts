import { DISCORD_PLAY_CONTINUITY_CAP_MIN, gameNameKey } from "./discord-play-rules";
import { detectVoiceParties, type VoicePartyInterval } from "./voice-party";

/**
 * R12 : état EN MÉMOIRE de la connexion permanente, pour les seuls membres ayant donné leur accord (les autres sont jetés à la
 * réception). Découpe le temps en périodes (membre, jeu, début, fin) et détecte les parties vocales. Aucune I/O. Le salon vocal
 * ne vit qu'ici (et 12 h au plus dans le tampon des parties) : il n'est jamais écrit.
 */
export type PlayedSpan = { guildId: string; discordId: string; gameName: string; from: number; to: number };
/** `gameName` nul : « en vocal ensemble », chacun son jeu. */
export type DetectedDiscordParty = { guildId: string; gameName: string | null; discordIds: string[]; startedAt: Date; endedAt: Date };

type Playing = { from: number; since: number };
type Member = { channelId: string | null; games: Map<string, Playing> };

const PARTY_BUFFER_MS = 12 * 60 * 60_000;

type VoiceSpan = PlayedSpan & { channelId: string };

/** Tranches d'un salon où au moins deux membres jouent et AUCUN jeu n'est commun à deux d'entre eux : « chacun son jeu ». */
function ownGameSegments(spans: readonly VoiceSpan[]): VoicePartyInterval[] {
  const bounds = [...new Set(spans.flatMap(s => [s.from, s.to]))].sort((a, b) => a - b);
  const out: VoicePartyInterval[] = [];
  for (let i = 0; i + 1 < bounds.length; i++) {
    const players = new Map<string, Set<string>>();
    for (const s of spans) {
      if (s.from > bounds[i] || s.to < bounds[i + 1]) continue;
      players.set(s.discordId, (players.get(s.discordId) ?? new Set()).add(gameNameKey(s.gameName)));
    }
    const games = [...players.values()].flatMap(set => [...set]);
    if (players.size < 2 || new Set(games).size < games.length) continue;
    for (const userId of players.keys()) out.push({ userId, channelId: spans[0].channelId, startedAt: new Date(bounds[i]), endedAt: new Date(bounds[i + 1]) });
  }
  return out;
}

function groupBy(spans: readonly VoiceSpan[], key: (s: VoiceSpan) => string): VoiceSpan[][] {
  const groups = new Map<string, VoiceSpan[]>();
  for (const s of spans) groups.set(key(s), [...groups.get(key(s)) ?? [], s]);
  return [...groups.values()];
}

export function createPlayTracker(options: { voice: boolean }) {
  let consented = new Set<string>();
  const guilds = new Map<string, { afk: string | null; members: Map<string, Member> }>();
  const spans: PlayedSpan[] = [];
  let voiceSpans: VoiceSpan[] = [];
  let ignored: ReadonlySet<string> = new Set();

  function guild(guildId: string) {
    let value = guilds.get(guildId);
    if (!value) guilds.set(guildId, value = { afk: null, members: new Map() });
    return value;
  }

  /** Ferme la période en cours d'un jeu jusqu'à `at` (jamais au-delà du plafond de continuité). */
  function close(guildId: string, discordId: string, member: Member, gameName: string, at: number) {
    const playing = member.games.get(gameName)!;
    const to = Math.min(at, playing.since + DISCORD_PLAY_CONTINUITY_CAP_MIN * 60_000);
    if (to > playing.from) {
      const span = { guildId, discordId, gameName, from: playing.from, to };
      spans.push(span);
      const afk = guild(guildId).afk;
      if (options.voice && member.channelId && member.channelId !== afk) voiceSpans.push({ ...span, channelId: member.channelId });
    }
    playing.from = Math.max(playing.from, at);
  }

  function closeAll(guildId: string, discordId: string, member: Member, at: number) {
    for (const gameName of member.games.keys()) close(guildId, discordId, member, gameName, at);
  }

  function member(guildId: string, discordId: string): Member | null {
    if (!consented.has(discordId)) return null;
    const members = guild(guildId).members;
    let value = members.get(discordId);
    if (!value) members.set(discordId, value = { channelId: null, games: new Map() });
    return value;
  }

  return {
    /** Retrait : ce qui est en mémoire et pas encore écrit est abandonné. Retourne `true` si un NOUVEL accord est apparu. */
    setConsented(ids: Iterable<string>): boolean {
      const next = new Set(ids);
      const added = [...next].some(id => !consented.has(id));
      consented = next;
      for (const { members } of guilds.values()) for (const id of [...members.keys()]) if (!next.has(id)) members.delete(id);
      voiceSpans = voiceSpans.filter(s => next.has(s.discordId));
      for (let i = spans.length - 1; i >= 0; i--) if (!next.has(spans[i].discordId)) spans.splice(i, 1);
      return added;
    },
    /** Noms écartés par un admin (éditeur de code, etc.) : jamais suivis. */
    setIgnored(keys: ReadonlySet<string>) { ignored = keys; },
    guild(guildId: string, afkChannelId: string | null, at: number) {
      for (const [discordId, value] of guild(guildId).members) closeAll(guildId, discordId, value, at);
      guilds.set(guildId, { afk: afkChannelId, members: new Map() });
    },
    presence(guildId: string, discordId: string, displayed: readonly string[], at: number) {
      const value = member(guildId, discordId);
      if (!value) return;
      const games = displayed.filter(name => !ignored.has(gameNameKey(name)));
      for (const gameName of [...value.games.keys()]) {
        if (games.includes(gameName)) continue;
        close(guildId, discordId, value, gameName, at);
        value.games.delete(gameName);
      }
      for (const gameName of games) if (!value.games.has(gameName)) value.games.set(gameName, { from: at, since: at });
    },
    voice(guildId: string, discordId: string, channelId: string | null, at: number) {
      const value = member(guildId, discordId);
      if (!value || value.channelId === channelId) return;
      closeAll(guildId, discordId, value, at);
      value.channelId = channelId;
    },
    /** Coupure : ferme tout à `at` puis oublie l'état (le prochain instantané le reconstruit). */
    gap(at: number) {
      for (const [guildId, { members }] of guilds) for (const [discordId, value] of members) closeAll(guildId, discordId, value, at);
      guilds.clear();
    },
    /** Périodes à écrire depuis le dernier appel (les périodes en cours sont coupées à `at` et se poursuivent). */
    flush(at: number): PlayedSpan[] {
      for (const [guildId, { members }] of guilds) for (const [discordId, value] of members) closeAll(guildId, discordId, value, at);
      voiceSpans = voiceSpans.filter(s => at - s.to <= PARTY_BUFFER_MS);
      return spans.splice(0);
    },
    /**
     * Même salon, même jeu, 2 membres ou plus, 15 minutes (règles de R03, `voice-party.ts`) : une partie par jeu et par groupe.
     * Chacun son jeu dans le même salon, 15 minutes : « en vocal ensemble ». Vocal sans jeu : rien. Relit tout le tampon : rejouable.
     */
    parties(): DetectedDiscordParty[] {
      const detect = (guildId: string, gameName: string | null, intervals: VoicePartyInterval[]) =>
        detectVoiceParties(intervals).map(p => ({ guildId, gameName, discordIds: p.userIds, startedAt: p.startedAt, endedAt: p.endedAt }));
      const games = groupBy(voiceSpans, s => JSON.stringify([s.guildId, gameNameKey(s.gameName)])).flatMap(group => detect(
        group[0].guildId, group[0].gameName, group.map(s => ({ userId: s.discordId, channelId: s.channelId, startedAt: new Date(s.from), endedAt: new Date(s.to) }))));
      const together = groupBy(voiceSpans, s => JSON.stringify([s.guildId, s.channelId]))
        .flatMap(group => detect(group[0].guildId, null, ownGameSegments(group)));
      return [...games, ...together];
    },
  };
}
