import { describe, expect, it } from "vitest";
import { buildSessionThreadName, buildTournamentThreadName, formatThreadDate, THREAD_NAME_MAX_LENGTH } from "./discord-thread-name";

// Heure murale de Paris stockée en UTC : lundi 7 décembre 2026, 21:00.
const monday = new Date("2026-12-07T21:00:00.000Z");

describe("noms de fils Discord", () => {
  it("date abrégée en français, heure murale lue telle quelle", () => {
    expect(formatThreadDate(monday)).toBe("lun. 7 déc. 21:00");
    expect(formatThreadDate(new Date("2026-12-07T09:05:00.000Z"))).toBe("lun. 7 déc. 09:05");
  });

  it("jeu retenu d'abord, puis la date", () => {
    expect(buildSessionThreadName({ gameName: "CS2", title: "Soirée des potes", date: monday })).toBe("Soirée des potes · lun. 7 déc. 21:00");
  });

  it("sans jeu : le titre de la soirée ; sans titre : un libellé neutre ; jamais d'identifiant", () => {
    expect(buildSessionThreadName({ gameName: null, title: "Soirée des potes", date: monday })).toBe("Soirée des potes · lun. 7 déc. 21:00");
    expect(buildSessionThreadName({ date: monday })).toBe("Soirée · lun. 7 déc. 21:00");
    expect(buildSessionThreadName({ gameName: "  ", title: "", date: monday })).not.toMatch(/cm[a-z0-9]{6}/);
  });

  it("nettoie mentions, liens, mise en forme et sauts de ligne", () => {
    const name = buildSessionThreadName({ gameName: "@everyone\n**gras** `code` https://x.fr/a#b", date: monday });
    expect(name).not.toMatch(/[@\n*`#]/);
    expect(name).not.toContain("://");
    expect(name).toContain("· lun. 7 déc. 21:00");
  });

  it("reste sous 100 caractères en gardant la date visible", () => {
    const name = buildSessionThreadName({ gameName: "Un jeu au nom interminable ".repeat(10), date: monday });
    expect(name.length).toBeLessThanOrEqual(THREAD_NAME_MAX_LENGTH);
    expect(name.endsWith("· lun. 7 déc. 21:00")).toBe(true);
  });

  it("tournoi : titre lisible, nettoyé et borné ; jamais l'identifiant", () => {
    expect(buildTournamentThreadName({ name: "Coupe d'hiver" })).toBe("Tournoi · Coupe d'hiver");
    expect(buildTournamentThreadName({ name: "@here" })).toBe("Tournoi · here");
    expect(buildTournamentThreadName({ name: "x".repeat(300) }).length).toBeLessThanOrEqual(THREAD_NAME_MAX_LENGTH);
    expect(buildTournamentThreadName({ name: "" })).toBe("Tournoi");
  });
});
