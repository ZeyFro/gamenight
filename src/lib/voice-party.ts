/**
 * R03 : « partie détectée en vocal » (docs/PARTIE_VOCALE.md). Calcul PUR à la lecture, à partir des intervalles vocaux déjà
 * consentis d'une soirée : rien n'est collecté ni écrit en plus, et AUCUNE XP (la soirée donne déjà la sienne).
 */

/** Temps passé avec au moins un autre membre pour compter dans une partie (valeur proposée, à valider par Maxime). */
export const VOICE_PARTY_MIN_MINUTES = 15;
/** Coupure tolérée (reconnexion, changement de micro) sans ouvrir une nouvelle partie (valeur proposée). */
export const VOICE_PARTY_MAX_BREAK_MINUTES = 5;

export function isVoicePartyEnabled(env: Record<string, string | undefined> = process.env) {
  return env.VOICE_PARTY_ENABLED === "true";
}

export type VoicePartyInterval = { userId: string; channelId: string; startedAt: Date; endedAt: Date };
export type VoiceParty = { startedAt: Date; endedAt: Date; seconds: number; userIds: string[] };

type Span = { userId: string; from: number; to: number };
type Segment = { from: number; to: number; users: string[] };

/** Tranches d'un salon pendant lesquelles au moins 2 membres DISTINCTS sont présents. */
function sharedSegments(spans: readonly Span[]): Segment[] {
  const events = spans
    .flatMap(s => [{ at: s.from, userId: s.userId, delta: 1 }, { at: s.to, userId: s.userId, delta: -1 }])
    .sort((a, b) => a.at - b.at);
  const present = new Map<string, number>();
  const segments: Segment[] = [];
  for (let i = 0; i < events.length; i++) {
    const { at, userId, delta } = events[i];
    const count = (present.get(userId) ?? 0) + delta;
    if (count > 0) present.set(userId, count);
    else present.delete(userId);
    const next = events[i + 1]?.at;
    if (next !== undefined && next > at && present.size >= 2) segments.push({ from: at, to: next, users: [...present.keys()] });
  }
  return segments;
}

function partiesOfChannel(spans: readonly Span[]): VoiceParty[] {
  const groups: Segment[][] = [];
  for (const segment of sharedSegments(spans)) {
    const last = groups.at(-1);
    if (last && segment.from - last[last.length - 1].to <= VOICE_PARTY_MAX_BREAK_MINUTES * 60_000) last.push(segment);
    else groups.push([segment]);
  }
  return groups.flatMap(group => {
    const totals = new Map<string, number>();
    for (const segment of group) {
      for (const userId of segment.users) totals.set(userId, (totals.get(userId) ?? 0) + segment.to - segment.from);
    }
    const kept = [...totals].filter(([, ms]) => ms >= VOICE_PARTY_MIN_MINUTES * 60_000).map(([userId]) => userId);
    if (kept.length < 2) return [];
    const from = group[0].from;
    const to = group[group.length - 1].to;
    // Un passage trop court est écarté, puis on recompte sans lui : ses tranches ne doivent pas gonfler la partie des autres.
    if (kept.length < totals.size) {
      return partiesOfChannel(spans
        .filter(s => kept.includes(s.userId) && s.to > from && s.from < to)
        .map(s => ({ userId: s.userId, from: Math.max(s.from, from), to: Math.min(s.to, to) })));
    }
    const seconds = Math.floor(group.reduce((sum, s) => sum + s.to - s.from, 0) / 1_000);
    return [{ startedAt: new Date(from), endedAt: new Date(to), seconds, userIds: kept.sort() }];
  });
}

export function detectVoiceParties(intervals: readonly VoicePartyInterval[]): VoiceParty[] {
  const channels = new Map<string, Span[]>();
  for (const i of intervals) {
    const spans = channels.get(i.channelId) ?? [];
    spans.push({ userId: i.userId, from: i.startedAt.getTime(), to: i.endedAt.getTime() });
    channels.set(i.channelId, spans);
  }
  return [...channels.values()].flatMap(partiesOfChannel).sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
}
