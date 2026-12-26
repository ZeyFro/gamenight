import { describe, expect, it } from "vitest";
import { isProfileHighlightsEnabled } from "./profile-highlights";
import { STATUS_DURATIONS, parseStatus } from "./profile-highlights-rules";

const now = new Date("2026-12-25T10:00:00Z");
const parse = (text: unknown, duration: unknown = "1j") => parseStatus(text, duration, now);

describe("statut du moment : règles", () => {
  it("nettoie le texte et calcule l'expiration depuis la durée choisie", () => {
    expect(parse("  Chaud \n pour\tce soir  ", "4h")).toEqual({ text: "Chaud pour ce soir", expiresAt: new Date("2026-12-25T14:00:00Z") });
    expect(STATUS_DURATIONS.map((d) => (parse("ok", d.id) as { expiresAt: Date }).expiresAt.getTime() - now.getTime())).toEqual([4, 24, 72, 168].map((h) => h * 3_600_000));
  });
  it("garde émojis composés, points de fin et heures", () => {
    for (const text of ["👨‍👩‍👧 à table...", "Dispo vers 21 h. Qui vient ?", "Je joue à #salon", "Version 2.5"]) expect(parse(text)).toMatchObject({ text });
  });
  it("#1077 : une phrase sans espace après le point n'est pas un lien ; « 。 » et les adresses IP en sont", () => {
    for (const text of ["Dispo à 21h.Qui vient ?", "Niv.max", "Go.Maintenant", "Version 1.2.3"]) expect(parse(text), text).toMatchObject({ text });
    for (const text of ["discord。gg/abc", "exemple｡fr", "1.1.1.1/x", "192.168.0.1", "truc.zz/abc", "Exemple.COM"]) expect(parse(text), text).toBe("link");
  });
  it("un statut fait seulement d'invisibles est vide, et ils ne cachent ni lien ni mention", () => {
    for (const text of ["\u034F", "\uFE0F", "\u3164", "\u2800", " \u2800\u034F \uFE0F "]) expect(parse(text), JSON.stringify(text)).toBe("empty");
    for (const text of ["ex\u034Femple.com", "ex\uFE0Femple.com", "ex\u2800emple.com"]) expect(parse(text), JSON.stringify(text)).toBe("link");
  });
  it("laisse intacts les émojis à sélecteur, à liant et les drapeaux", () => {
    for (const text of ["❤️", "#️⃣", "🏳️‍🌈", "🇫🇷", "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}"]) expect(parse(text), text).toMatchObject({ text });
  });
  it("compte les caractères, pas les demi-caractères", () => {
    expect(parse("🎮".repeat(80))).toMatchObject({ text: "🎮".repeat(80) });
    expect(parse("a".repeat(81))).toBe("too_long");
  });
  it("refuse liens, mentions, vide et durée inconnue", () => {
    for (const text of ["https://exemple", "va sur www.truc", "exemple.fr", "discord . gg/abc", "exemple．com", "ex\u200Bemple.com", "ex\u200Demple.com"]) expect(parse(text), text).toBe("link");
    for (const text of ["@everyone", "salut ＠here", "<@123>", "<#456>", "<:x:1>", "moi@mail"]) expect(parse(text), text).toBe("mention");
    expect(parse(" \u200B \u0007 ")).toBe("empty");
    expect(parse(12)).toBe("empty");
    expect(parse("ok", "100j")).toBe("duration");
  });
  it("interrupteur : éteint par défaut, et sans la V6", () => {
    const on = { PROFILE_HIGHLIGHTS_ENABLED: "true", V6_ENABLED: "true", NEW_DESIGN_ENABLED: "true" };
    expect(isProfileHighlightsEnabled(on)).toBe(true);
    expect(isProfileHighlightsEnabled({})).toBe(false);
    expect(isProfileHighlightsEnabled({ ...on, PROFILE_HIGHLIGHTS_ENABLED: "1" })).toBe(false);
    expect(isProfileHighlightsEnabled({ ...on, V6_ENABLED: "" })).toBe(false);
  });
});
