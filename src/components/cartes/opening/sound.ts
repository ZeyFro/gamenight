import { REVEAL_MS, suspenseMs, type OpeningRoute } from "./timeline";

/** Accord de révélation de chaque rareté, en hertz. */
const BASS = [146.83, 164.81, 196, 220, 246.94, 293.66];

/**
 * Bande sonore synthétisée (maquette V5.2) : froissement filtré, impact grave, accord de révélation. Tout est programmé d'avance sur
 * l'horloge audio ; avant la fin du suspense, les sons sont les mêmes pour toutes les raretés, mais
 * certains sont placés selon la durée du suspense (chorégraphie de la maquette V5.2), donc pas au même instant.
 * Renvoie de quoi la couper net.
 */
export function playOpeningSound(a: AudioContext, rank: number, route: OpeningRoute, summit = 0): () => void {
  const lead = suspenseMs(rank) / 1000;
  const d = REVEAL_MS[rank] / 1000;
  let base = a.currentTime + 0.012;
  const mix = a.createDynamicsCompressor();
  mix.connect(a.destination);
  const sources: AudioScheduledSourceNode[] = [];

  function play(source: AudioScheduledSourceNode, to: AudioNode, at: number, length: number, volume: number) {
    const gain = a.createGain();
    const start = base + at;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.016);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    to.connect(gain);
    gain.connect(mix);
    source.start(start);
    source.stop(start + length + 0.02);
    sources.push(source);
  }
  function ping(hz: number, end: number, at: number, len: number, vol: number, type: OscillatorType = "sine") {
    const o = a.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(hz, base + at);
    o.frequency.exponentialRampToValueAtTime(end, base + at + len);
    play(o, o, at, len, vol);
  }
  const hiss = a.createBuffer(1, a.sampleRate, a.sampleRate);
  const samples = hiss.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  function air(at: number, len: number, from: number, to: number, vol: number) {
    const s = a.createBufferSource();
    const f = a.createBiquadFilter();
    s.buffer = hiss;
    f.type = "bandpass";
    f.frequency.setValueAtTime(from, base + at);
    f.frequency.exponentialRampToValueAtTime(to, base + at + len);
    s.connect(f);
    play(s, f, at, len, vol);
  }

  ping(92, 50, 0, 0.61, 0.18);
  air(0.48, 0.75, 360, 2450, 0.15);
  ping(330, 494, 0.69, 0.52, 0.082);
  ping(83, 40, 1.35, 0.42, 0.26);
  air(1.36, 0.16, 2800, 145, 0.24);
  for (let t = 1.91, j = 0; t < lead - 0.25; t += 0.43, j++) {
    const f = 110 * [1, 1.5, 2, 2.25, 3, 4][j % 6];
    ping(f, f, t, 0.33, 0.041);
    if (j % 2 === 0) ping(68, 45, t, 0.31, 0.095);
  }
  if (route === "stairs") ping(154, 35, 1.91 + (lead - 1.91) * 0.32, 0.68, 0.14);
  if (route === "mirror") air(1.91 + (lead - 1.91) * 0.29, 0.87, 400, 3100, 0.18);
  if (lead > 8) {
    const cue = lead > 10 ? 5.8 : 5.25;
    for (let i = 0; i < 4; i++) ping(195 + 65 * i, route === "stairs" ? 260 + 65 * i : 110, cue + 0.36 * i, 0.34, 0.07);
  }
  if (lead > 10) air(9.07, 0.91, 230, 2600, 0.21);

  // Révélation : le timbre peut enfin dépendre de la rareté.
  base += lead;
  // Acte du Sommet (`summit` secondes) : bourdon grave, montée et carillon. La révélation est décalée d'autant.
  if (summit > 0) {
    ping(55, 52, 0, summit, 0.16);
    ping(82.5, 110, 0, summit, 0.07, "triangle");
    [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.51, 1567.98].forEach((hz, i) => ping(hz, hz, 0.35 + i * 0.3, 0.9, 0.05));
    air(summit - 1.1, 1.1, 260, 5200, 0.24);
    base += summit;
  }
  air(0.01, 0.26, 7200, 900, 0.29);
  ping(120, 45, 0.02, 0.28, 0.18);
  ping(84, 340, 0.13, d * 0.69, 0.09, "triangle");
  const freq = BASS[rank];
  for (let i = 0; i <= rank; i++) {
    const note = freq * [1, 1.5, 2, 2.5, 3, 4][i];
    ping(note, note, 0.18 + i * 0.16, 0.52, 0.056);
  }
  air(d * 0.64, d * 0.4, 340, 3500, 0.25);
  ping(146, 35, d * 0.83, 0.59, 0.42);
  air(d * 0.82, 0.51, 1800, 90, 0.32);
  [1, 1.5, 2, 2.5, 3].forEach((ratio, i) => {
    ping(freq * ratio, freq * ratio, d + i * 0.045, 0.65 + rank * 0.13, 0.09 - i * 0.009);
    air(d + i * 0.042, 0.088, 3300, 700, 0.064);
  });

  return () => {
    for (const source of sources) source.stop();
    mix.disconnect();
  };
}
