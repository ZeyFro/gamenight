import { describe, expect, it } from "vitest";
import { detectVoiceParties, isVoicePartyEnabled, type VoicePartyInterval } from "./voice-party";

const T0 = Date.UTC(2030, 0, 1, 20);
const iv = (userId: string, from: number, to: number, channelId = "c1"): VoicePartyInterval =>
  ({ userId, channelId, startedAt: new Date(T0 + from * 60_000), endedAt: new Date(T0 + to * 60_000) });
const short = (intervals: VoicePartyInterval[]) => detectVoiceParties(intervals).map(p => [p.userIds.join("+"), p.seconds / 60]);

describe("partie détectée en vocal", () => {
  it("n'est allumée que par la valeur exacte true", () => {
    expect(isVoicePartyEnabled({})).toBe(false);
    expect(isVoicePartyEnabled({ VOICE_PARTY_ENABLED: "1" })).toBe(false);
    expect(isVoicePartyEnabled({ VOICE_PARTY_ENABLED: "true" })).toBe(true);
  });

  it("demande 2 membres distincts, dans le même salon, pendant 15 minutes", () => {
    expect(short([iv("a", 0, 60)])).toEqual([]);
    expect(short([iv("a", 0, 60), iv("a", 0, 60)])).toEqual([]);
    expect(short([iv("a", 0, 60), iv("b", 0, 60, "c2")])).toEqual([]);
    expect(short([iv("a", 0, 30), iv("b", 30, 60)])).toEqual([]);
    expect(short([iv("a", 0, 60), iv("b", 46, 60)])).toEqual([]);
    expect(short([iv("a", 0, 60), iv("b", 45, 60)])).toEqual([["a+b", 15]]);
  });

  it("tolère une coupure de 5 minutes sans la compter, et sépare au-delà", () => {
    expect(short([iv("a", 0, 90), iv("b", 0, 10), iv("b", 15, 25)])).toEqual([["a+b", 20]]);
    expect(short([iv("a", 0, 90), iv("b", 0, 20), iv("b", 26, 50)])).toEqual([["a+b", 20], ["a+b", 24]]);
  });

  it("écarte un passage trop court sans gonfler la partie des autres", () => {
    expect(short([iv("a", 0, 60), iv("b", 0, 20), iv("c", 21, 23)])).toEqual([["a+b", 20]]);
    // a n'atteint 15 min qu'en additionnant deux visiteurs trop brefs : aucune partie.
    expect(short([iv("a", 0, 60), iv("b", 0, 10), iv("c", 10, 20)])).toEqual([]);
  });

  it("ne réunit jamais des personnes qui ne se sont pas croisées", () => {
    expect(short([iv("a", 0, 20), iv("b", 0, 40), iv("c", 20, 40)])).toEqual([["a+b", 20], ["b+c", 20]]);
    expect(short([iv("a", 0, 20), iv("b", 0, 20), iv("c", 23, 43), iv("d", 23, 43)])).toEqual([["a+b", 20], ["c+d", 20]]);
    // Tous se sont croisés pendant la tranche à trois : une seule partie.
    expect(short([iv("a", 0, 30), iv("b", 0, 60), iv("c", 20, 60)])).toEqual([["a+b+c", 60]]);
    // Un bref relais par un troisième ne coupe pas la partie des deux autres.
    expect(short([iv("a", 0, 10), iv("a", 11, 21), iv("b", 0, 21), iv("c", 10, 11)])).toEqual([["a+b", 20]]);
  });

  it("garde le temps réellement partagé quand d'autres ne se sont pas croisés", () => {
    expect(short([iv("b", 0, 20), iv("c", 0, 20), iv("a", 0, 10), iv("d", 10, 20)])).toEqual([["b+c", 20]]);
    expect(short([iv("a", 0, 28), iv("b", 0, 28), iv("c", 0, 14), iv("d", 14, 28)])).toEqual([["a+b", 28]]);
    expect(short([iv("a", 0, 60), iv("b", 0, 60), iv("c", 0, 10), iv("d", 20, 60)])).toEqual([["a+b+d", 60]]);
    expect(short([iv("a", 0, 60), iv("b", 0, 60), iv("c", 0, 10), iv("d", 20, 40)])).toEqual([["a+b+d", 60]]);
  });

  it("arrivée tardive : début, durée et effectif bornés au temps de présence du lecteur", () => {
    const evening = [iv("a", 0, 170), iv("b", 0, 120), iv("c", 100, 150)];
    expect(detectVoiceParties(evening, "c")).toEqual([
      { startedAt: new Date(T0 + 100 * 60_000), endedAt: new Date(T0 + 150 * 60_000), seconds: 3000, userIds: ["a", "b", "c"] },
    ]);
    expect(detectVoiceParties(evening, "d")).toEqual([]);
  });

  it("sépare deux salons et compte chaque joueur une seule fois", () => {
    expect(short([iv("a", 0, 30), iv("a", 10, 40), iv("b", 0, 40), iv("c", 0, 20, "c2"), iv("d", 0, 20, "c2")]))
      .toEqual([["a+b", 40], ["c+d", 20]]);
  });
});
