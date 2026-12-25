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

const pairs = (users: readonly string[]) => users.flatMap((a, i) => users.slice(i + 1).map(b => JSON.stringify([a, b].sort())));

/**
 * Dans un groupe, tous les joueurs se sont croisés deux à deux : personne n'est listé avec quelqu'un qu'il n'a jamais rencontré
 * (A avec B, puis B avec C : deux parties). Une tranche rejoint, après une coupure courte, chaque groupe qui reste ainsi ; sinon
 * elle en ouvre un, amorcé avec les tranches précédentes réduites à ses propres joueurs, pour ne pas perdre leur temps partagé.
 */
function groupSegments(segments: readonly Segment[]): Segment[][] {
  const maxBreak = VOICE_PARTY_MAX_BREAK_MINUTES * 60_000;
  const groups: { segments: Segment[]; users: Set<string>; met: Set<string> }[] = [];
  segments.forEach((segment, index) => {
    const met = pairs(segment.users);
    const accepting = groups.filter(g => {
      if (segment.from - g.segments[g.segments.length - 1].to > maxBreak) return false;
      const known = new Set([...g.met, ...met]);
      return pairs([...new Set([...g.users, ...segment.users])]).every(pair => known.has(pair));
    });
    for (const group of accepting) {
      group.segments.push(segment);
      for (const userId of segment.users) group.users.add(userId);
      for (const pair of met) group.met.add(pair);
    }
    if (accepting.length) return;
    const seeded = [segment];
    for (let i = index - 1; i >= 0 && seeded[0].from - segments[i].to <= maxBreak; i--) {
      const users = segments[i].users.filter(u => segment.users.includes(u));
      if (users.length >= 2) seeded.unshift({ ...segments[i], users });
    }
    groups.push({ segments: seeded, users: new Set(segment.users), met: new Set(met) });
  });
  return groups.map(g => g.segments);
}

/** Tranches de chaque partie d'un salon. */
function partiesOf(segments: readonly Segment[]): Segment[][] {
  return groupSegments(segments).flatMap(group => {
    const totals = new Map<string, number>();
    for (const segment of group) {
      for (const userId of segment.users) totals.set(userId, (totals.get(userId) ?? 0) + segment.to - segment.from);
    }
    const kept = new Set([...totals].filter(([, ms]) => ms >= VOICE_PARTY_MIN_MINUTES * 60_000).map(([userId]) => userId));
    if (kept.size < 2) return [];
    // Un passage trop court est écarté, puis on recompte sans lui : ses tranches ne doivent pas gonfler la partie des autres.
    if (kept.size < totals.size) {
      return partiesOf(group.map(s => ({ ...s, users: s.users.filter(u => kept.has(u)) })).filter(s => s.users.length >= 2));
    }
    return [group];
  });
}

/** `viewerId` : début, durée et joueurs sont alors bornés aux tranches où cette personne était présente. */
function partiesOfChannel(spans: readonly Span[], viewerId?: string): VoiceParty[] {
  const views = partiesOf(sharedSegments(spans))
    .map(group => (viewerId ? group.filter(s => s.users.includes(viewerId)) : group))
    .filter(group => group.length)
    .map(group => ({ group, users: new Set(group.flatMap(s => s.users)), froms: new Set(group.map(s => s.from)) }));
  // Une partie entièrement contenue dans une autre (mêmes moments, mêmes personnes) n'est pas répétée.
  const inside = (a: (typeof views)[number], b: (typeof views)[number]) =>
    [...a.users].every(u => b.users.has(u)) && [...a.froms].every(f => b.froms.has(f));
  return views
    .filter((view, i) => !views.some((other, j) => i !== j && inside(view, other) && (j < i || !inside(other, view))))
    .map(({ group, users }) => ({
      startedAt: new Date(group[0].from),
      endedAt: new Date(group[group.length - 1].to),
      seconds: Math.floor(group.reduce((sum, s) => sum + s.to - s.from, 0) / 1_000),
      userIds: [...users].sort(),
    }));
}

export function detectVoiceParties(intervals: readonly VoicePartyInterval[], viewerId?: string): VoiceParty[] {
  const channels = new Map<string, Span[]>();
  for (const i of intervals) {
    const spans = channels.get(i.channelId) ?? [];
    spans.push({ userId: i.userId, from: i.startedAt.getTime(), to: i.endedAt.getTime() });
    channels.set(i.channelId, spans);
  }
  return [...channels.values()].flatMap(spans => partiesOfChannel(spans, viewerId)).sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
}
