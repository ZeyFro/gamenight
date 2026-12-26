import { describe, expect, it } from "vitest";
import { parseRequest, type AssistantGame, type AssistantMember } from "./parse";
import { normalizeText } from "./text";

const g = (id: string, name: string): AssistantGame => ({ id, name });
const GAMES = [
  g("lethal", "Lethal Company"), g("valheim", "Valheim"), g("7days", "7 Days to Die"), g("l4d2", "Left 4 Dead 2"), g("portal", "Portal"), g("portal2", "Portal 2"),
  g("civ5", "Sid Meier's Civilization V"), g("civ6", "Sid Meier's Civilization VI"), g("rl", "Rocket League"), g("lol", "League of Legends"), g("rust", "Rust"),
  g("away", "A Way Out"), g("pokemon", "Pokémon Unite"), g("ac", "Assassin's Creed Shadows"), g("cs2", "Counter-Strike 2"),
];
const m = (id: string, name: string, discordId?: string): AssistantMember => ({ id, name, discordId });
const MEMBERS = [
  m("paul", "Paul", "111111111111111111"), m("zoe", "Zoé"), m("max1", "Max_75"), m("max2", "Maxime"), m("lili", "Lili et Tom"),
  m("samir", "Samir"), m("vendredi13", "Jason"), m("dup1", "Alex"), m("dup2", "alex"), m("tele", "x‿TeleFrag‿x"),
];
/** Jeudi 24 décembre 2026, 15 h à Paris. */
const THURSDAY = new Date(Date.UTC(2026, 11, 24, 15, 0));
const at = (year: number, month: number, day: number, hour: number, minute = 0) => new Date(Date.UTC(year, month - 1, day, hour, minute));
const parse = (text: string, now = THURSDAY) => parseRequest(text, now, GAMES, MEMBERS);
const draft = (text: string, now = THURSDAY) => parse(text, now).draft;
const when = (text: string, now = THURSDAY) => { const { date, time, questions } = draft(text, now); return questions.some((q) => q.kind === "when") ? "?" : `${date} ${time}`; };
const choices = (text: string, now = THURSDAY) => draft(text, now).questions.filter((q) => q.kind === "when").map((q) => q.choices.map((c) => [c.date, c.time].filter(Boolean).join(" ")));

describe("assistant — phrase complète", () => {
  it("comprend l'exemple du cahier", () => {
    expect(parse("soirée Lethal Company vendredi 21h avec Paul et Zoé")).toMatchObject({
      intent: "session", draft: { gameId: "lethal", date: "2026-12-25", time: "21:00", guestIds: expect.arrayContaining(["paul", "zoe"]), questions: [], notes: [] },
    });
  });

  it.each([
    "SOIRÉE LETHAL COMPANY VENDREDI 21H AVEC PAUL ET ZOÉ",
    "soiree lethal company vendredi 21h avec paul et zoe",
    "soirre lethal compagny vendrdi 21h avec paull, zoe",
    "Salut ! Tu peux organiser une soirée vendredi à 21 h avec Paul & Zoé sur Lethal Company stp ?",
    "avec Zoé et Paul vendredi à 21:00 on joue à Lethal Company",
    "Invite Paul et Zoé pour jouer à lethal company vendredi 21 heures",
    "vendredi soir 9h, Lethal-Company, avec Paul + Zoé !!!",
    "prépare une soirée « Lethal Company » le 25/12 de 21h à 23h30 avec Zoé, Paul",
    "soirée lethal company vendredi 25 décembre vingt et une heures avec paul et zoé",
    "partie de lethal vendredi 21h00 avec Paul, Zoé et moi",
  ])("lit la même soirée dans « %s »", (text) => {
    const { intent, draft: found } = parse(text);
    expect(intent).toBe("session");
    expect(found).toMatchObject({ gameId: "lethal", date: "2026-12-25", time: "21:00", questions: [] });
    expect([...found.guestIds].sort()).toEqual(["paul", "zoe"]);
  });
});

describe("assistant — dates en heure de Paris", () => {
  it.each([
    ["soirée ce soir 21h30", "2026-12-24 21:30"],
    ["soirée ce soir à 9h", "2026-12-24 21:00"],
    ["soirée demain 20h", "2026-12-25 20:00"],
    ["soirée demin soir 20h", "2026-12-25 20:00"],
    ["soirée 2main 20h", "2026-12-25 20:00"],
    ["soirée après-demain 21h", "2026-12-26 21:00"],
    ["soirée dans 2 jours à 21h", "2026-12-26 21:00"],
    ["soirée dans deux semaines 21h", "2027-01-07 21:00"],
    ["soirée dans 2 mois 21h", "2027-02-24 21:00"],
    ["soirée dans 2h", "2026-12-24 17:00"],
    ["soirée dans 90 minutes", "2026-12-24 16:30"],
    ["soirée samedi 14h", "2026-12-26 14:00"],
    ["soirée dimanche midi", "2026-12-27 12:00"],
    ["soirée cet après-midi 5h", "2026-12-24 17:00"],
    ["soirée samedi 10h du matin", "2026-12-26 10:00"],
    ["soirée vendredi en huit 21h", "2027-01-01 21:00"],
    ["soirée mardi de la semaine prochaine 21h", "2026-12-29 21:00"],
    ["soirée le 28 à 21h", "2026-12-28 21:00"],
    ["soirée le 3 mars à 21h", "2027-03-03 21:00"],
    ["soirée le 1er janvier 21h", "2027-01-01 21:00"],
    ["soirée 2026-12-31 22:15", "2026-12-31 22:15"],
    ["soirée 31/12/2026 à 22h15", "2026-12-31 22:15"],
    ["soirée samedi 21h et demie", "2026-12-26 21:30"],
    ["soirée ce soir minuit", "2026-12-25 00:00"],
    ["soirée ce soir à 1h", "2026-12-25 01:00"],
    ["soirée samedi soir 1h", "2026-12-27 01:00"],
    ["soirée 21h", "2026-12-24 21:00"],
  ])("%s → %s", (text, expected) => expect(when(text)).toBe(expected));

  it("après minuit, « ce soir » reste la nuit en cours ou le soir du jour", () => {
    const saturday = at(2026, 12, 26, 0, 30);
    expect(when("soirée ce soir 21h", saturday)).toBe("2026-12-26 21:00");
    expect(when("soirée ce soir 2h", saturday)).toBe("2026-12-26 02:00");
    expect(when("soirée cette nuit à minuit", saturday)).toBe("2026-12-27 00:00");
  });

  it("après minuit, « demain » est demandé", () => {
    expect(choices("soirée demain 21h", at(2026, 12, 26, 0, 30))).toEqual([["2026-12-26 21:00", "2026-12-27 21:00"]]);
    expect(when("soirée demain 21h", at(2026, 12, 26, 4, 0))).toBe("2026-12-27 21:00");
  });

  it.each([
    ["soirée jeudi 21h", [["2026-12-24 21:00", "2026-12-31 21:00"]]],
    ["soirée vendredi prochain 21h", [["2026-12-25 21:00", "2027-01-01 21:00"]]],
    ["soirée vendredi ou samedi 21h", [["2026-12-25 21:00", "2026-12-26 21:00"]]],
    ["soirée ce week-end 21h", [["2026-12-26 21:00", "2026-12-27 21:00"]]],
    ["soirée vendredi 26 21h", [["2026-12-25 21:00", "2026-12-26 21:00"]]],
    ["soirée vendredi 21h ou 22h", [["21:00", "22:00"]]],
    ["soirée vendredi 9h", [["09:00", "21:00"]]],
    ["soirée vendredi", [["19:00", "20:00", "21:00", "22:00"]]],
    ["soirée vendredi à 1h", [["2026-12-25 01:00", "2026-12-26 01:00"]]],
    ["soirée vendredi minuit", [["2026-12-25 00:00", "2026-12-26 00:00"]]],
    ["soirée vendredi 25h", [["19:00", "20:00", "21:00", "22:00"]]],
    ["soirée vendredi 21h75", [["19:00", "20:00", "21:00", "22:00"]]],
    ["soirée 14h", [["2026-12-25 14:00", "2026-12-26 14:00"]]],
    ["soirée ce soir 15h10", [["2026-12-24 15:45", "2026-12-24 16:45", "2026-12-25 15:10"]]],
    ["soirée aujourd'hui 14h", [["2026-12-25 14:00", "2026-12-26 14:00"]]],
    ["soirée 23/12 21h", [["2027-12-23 21:00"]]],
  ])("hésite et propose : %s", (text, expected) => expect(choices(text)).toEqual(expected));

  it("refuse une date qui n'existe pas, passée ou trop lointaine, sans en inventer une", () => {
    for (const text of ["soirée 31 février 21h", "soirée 45/12 21h", "soirée le 32 à 21h", "soirée 01/01/2020 21h", "soirée dans 5000 jours 21h", "soirée 25/12/2099 21h"]) {
      expect(draft(text), text).toMatchObject({ date: null });
      expect(choices(text)[0].length, text).toBeGreaterThan(0);
    }
  });

  it("demande le jour et l'heure quand il n'y en a pas", () => {
    expect(choices("crée une soirée Valheim")).toEqual([["2026-12-24", "2026-12-25", "2026-12-26"], ["19:00", "20:00", "21:00", "22:00"]]);
  });

  it("ne propose jamais un moment passé", () => {
    const late = at(2026, 12, 24, 21, 45);
    for (const text of ["soirée ce soir", "soirée 21h", "soirée jeudi 21h", "soirée ce soir 21h", "soirée", "soirée jeudi 20h ou vendredi 20h"]) {
      const { date, questions } = draft(text, late);
      for (const choice of questions.flatMap((q) => q.choices)) {
        const chosen = at(...((choice.date ?? date ?? "2026-12-25").split("-").map(Number) as [number, number, number]), 0).getTime();
        const [h, min] = (choice.time ?? "23:59").split(":").map(Number);
        expect(chosen + (h * 60 + min) * 60_000, `${text} → ${choice.label}`).toBeGreaterThan(late.getTime());
      }
    }
  });

  it("signale l'heure sautée et l'heure rejouée du changement d'heure", () => {
    const march = draft("soirée demain à 2h30 du matin", at(2027, 3, 27, 15));
    // « demain » désigne la nuit sautée : on le dit au lieu de demander « quelle nuit » (#1111).
    expect(march.questions[0].text).toContain("n’existe pas");
    const skipped = draft("soirée ce soir à 2h30", at(2027, 3, 27, 22));
    expect(skipped).toMatchObject({ date: null, questions: [{ text: expect.stringContaining("n’existe pas"), choices: [{ time: "01:30" }, { time: "03:30" }] }] });
    const twice = draft("soirée ce soir à 2h30", at(2026, 10, 24, 22));
    expect(twice).toMatchObject({ date: null, questions: [{ text: expect.stringContaining("deux fois") }] });
    // Une durée se compte en temps réel : 2 h après 1 h 30, il est 4 h 30 en mars et 2 h 30 en octobre.
    expect(when("soirée dans 2h", at(2027, 3, 28, 1, 30))).toBe("2027-03-28 04:30");
  });
});

describe("assistant — jeux", () => {
  it.each([
    ["soirée 7 days to die demain 21h", "7days"], ["soirée left 4 dead 2 demain 21h", "l4d2"], ["soirée portal 2 demain 21h", "portal2"], ["soirée portal demain 21h", "portal"],
    ["soirée LoL demain 21h", "lol"], ["soirée cs2 demain 21h", "cs2"], ["soirée a way out demain 21h", "away"], ["soirée pokemon demain 21h", "pokemon"],
    ["soirée assassins creed demain 21h", "ac"], ["soirée rocket ligue demain 21h", "rl"], ["soirée valhiem demain 21h", "valheim"], ["soirée compagny demain 21h", "lethal"],
    ["Valheim", "valheim"], ["on se fait un petit rust demain 21h ?", "rust"],
  ])("%s → %s", (text, id) => { expect(parse(text).intent).toBe("session"); expect(draft(text).gameId).toBe(id); });

  it("demande lequel quand plusieurs jeux correspondent", () => {
    for (const [text, ids] of [["soirée civilization demain 21h", ["civ5", "civ6"]], ["soirée Valheim ou Rust demain 21h", ["valheim", "rust"]]] as const) {
      const found = draft(text);
      expect(found.gameId).toBeNull();
      expect(found.questions[0]).toMatchObject({ kind: "game" });
      expect(found.questions[0].choices.map((c) => c.gameId).sort()).toEqual([...ids].sort());
    }
  });

  it("dit qu'il ne trouve pas un jeu inconnu", () => {
    expect(draft("soirée zorglub demain 21h")).toMatchObject({ gameId: null, notes: [expect.stringContaining("zorglub")] });
  });
});

describe("assistant — joueurs", () => {
  it("demande qui quand plusieurs joueurs portent ce nom", () => {
    const found = draft("soirée valheim demain 21h avec max, alex et Samir");
    expect(found.guestIds).toEqual(["samir"]);
    expect(found.questions.map((q) => [q.kind, q.choices.map((c) => c.guestId)])).toEqual([["guest", ["max1", "max2"]], ["guest", ["dup1", "dup2"]]]);
  });

  it("reconnaît un pseudo composé, stylisé, fautif ou mentionné", () => {
    expect(draft("soirée demain 21h avec Lili et Tom et Zoé").guestIds.sort()).toEqual(["lili", "zoe"]);
    expect(draft("soirée demain 21h avec telefrag").guestIds).toEqual(["tele"]);
    expect(draft("soirée demain 21h avec samirr").guestIds).toEqual(["samir"]);
    expect(draft("soirée demain 21h avec <@111111111111111111> et <@!222222222222222222>")).toMatchObject({ guestIds: ["paul"], notes: [expect.stringContaining("une mention")] });
  });

  it("ne devine pas un joueur inconnu et ne lit pas un prénom hors de « avec »", () => {
    expect(draft("soirée demain 21h avec Gontran")).toMatchObject({ guestIds: [], notes: [expect.stringContaining("gontran")] });
    expect(draft("soirée paul demain 21h").guestIds).toEqual([]);
    expect(draft("soirée demain 21h avec moi et les potes")).toMatchObject({ guestIds: [], notes: [] });
  });

  it("garde un joueur qui porte le nom d'un jeu", () => {
    const found = parseRequest("soirée valheim demain 21h avec Rust", THURSDAY, GAMES, [...MEMBERS, m("rusty", "Rust")]).draft;
    expect(found).toMatchObject({ gameId: "valheim", guestIds: ["rusty"], questions: [] });
  });
});

describe("assistant — joueurs refusés", () => {
  it.each([
    "avec Zoé sans Paul", "avec Zoé mais pas Paul", "avec Zoé, n'invite pas Paul", "avec Zoé sauf Paul", "sans Paul mais avec Zoé", "sans Paul mais Zoé", "avec Zoé, pas avec Paul", "AVEC ZOÉ SANS PAUL",
    "avec Zoé, je ne veux pas inviter Paul", "avec Zoé, ne pas inviter Paul", "avec Zoé, n’invite surtout pas Paul", "avec Paul et Zoé, mais pas Paul", "avec Zoé hormis paull", "avec Zoé et pas Paul", "avec Zoé, je veux pas Paul", "avec Zoé, veux pas Paul", "avec Zoé, on ne peut pas avec Paul",
    "avec Zoé, Paul ne vient pas", "avec Zoé et Paul ne peut pas", "Paul n'est pas dispo, invite Zoé", "avec Zoé, Paul est pas là", "avec <@111111111111111111> et Zoé sans Paul",
    "avec Zoé sans <@111111111111111111>", "avec Zoé, <@!111111111111111111> ne vient pas",
  ])("%s → Zoé seule, et le dit", (text) => {
    expect(draft(`soirée valheim demain 21h ${text}`)).toMatchObject({ gameId: "valheim", guestIds: ["zoe"], questions: [], notes: ["Je n’invite pas Paul, comme demandé."] });
  });

  it("refuse toute la liste, jusqu'au prochain « avec »", () => {
    expect(draft("soirée demain 21h sans Paul ni Zoé avec Samir")).toMatchObject({ guestIds: ["samir"], notes: ["Je n’invite pas Paul et Zoé, comme demandé."] });
    expect(draft("soirée demain 21h avec Samir sauf Paul et Zoé").guestIds).toEqual(["samir"]);
    expect(draft("soirée demain 21h avec Samir, Paul et Zoé ne viennent pas").guestIds).toEqual(["samir"]);
  });

  it("un nom refusé disparaît aussi des choix", () => {
    expect(draft("soirée demain 21h avec max sans Maxime")).toMatchObject({ guestIds: ["max1"], questions: [] });
    expect(draft("soirée demain 21h avec Zoé sans max")).toMatchObject({ guestIds: ["zoe"], questions: [], notes: ["Je n’invite pas « max », comme demandé."] });
  });

  it("garde le jeu et ne prend pas toute négation pour un refus", () => {
    expect(draft("soirée demain 21h avec Zoé sur valhiem sans Paul")).toMatchObject({ gameId: "valheim", guestIds: ["zoe"] });
    expect(draft("soirée demain 21h sans Paul, valhiem")).toMatchObject({ gameId: "valheim", guestIds: [] });
    expect(draft("soirée valheim demain 21h avec Zoé et pourquoi pas Paul").guestIds.sort()).toEqual(["paul", "zoe"]);
    expect(draft("soirée valheim demain 21h avec Paul sans faute et Zoé").guestIds.sort()).toEqual(["paul", "zoe"]);
    expect(draft("soirée valheim demain 21h avec Paul + Zoé, pas trop long")).toMatchObject({ guestIds: expect.arrayContaining(["paul", "zoe"]), notes: [] });
    expect(draft("soirée valheim demain 21h avec Paul sans Gontran")).toMatchObject({ guestIds: ["paul"], notes: [] });
  });
});

describe("assistant — jeux refusés", () => {
  const refused = "Je ne choisis pas Valheim, comme demandé.";
  it.each(["sans Valheim", "mais pas Valheim", "sauf Valheim", "pas de Valheim", "on ne joue pas à Valheim", "je ne veux pas jouer à Valheim", "SANS VALHEIM", "sans valhiem", "tout sauf valhiem"])("%s → aucun jeu, et le dit", (text) => {
    expect(draft(`soirée demain 21h ${text}`)).toMatchObject({ gameId: null, date: "2026-12-25", questions: [], notes: [refused] });
  });
  it.each(["Rust pas Valheim", "sans Valheim mais Rust", "Rust, sans valhiem", "sans Valheim, plutôt Rust"])("%s → Rust", (text) => {
    expect(draft(`soirée ${text} demain 21h`)).toMatchObject({ gameId: "rust", questions: [], notes: [refused] });
  });
  it("refuse toute la liste et retire le jeu des choix", () => {
    expect(draft("soirée demain 21h sans Valheim ni Rust")).toMatchObject({ gameId: null, notes: ["Je ne choisis pas Valheim et Rust, comme demandé."] });
    expect(draft("soirée demain 21h sauf Valheim et Rust").gameId).toBeNull();
    expect(draft("soirée civilization demain 21h sans Sid Meier's Civilization V")).toMatchObject({ gameId: "civ6", questions: [] });
  });
  it("ne confond pas joueur refusé et jeu voulu", () => {
    for (const text of ["soirée demain 21h sans Paul sur Valheim", "soirée sans Paul, Valheim demain 21h", "soirée demain 21h pourquoi pas Valheim", "Paul ne vient pas, soirée Valheim demain 21h"]) expect(draft(text).gameId, text).toBe("valheim");
    expect(draft("soirée demain 21h avec Paul, pas Valheim, et Zoé")).toMatchObject({ gameId: null, notes: [refused] });
    expect(draft("soirée demain 21h avec Paul, pas Valheim, et Zoé").guestIds.sort()).toEqual(["paul", "zoe"]);
  });
});

describe("assistant — intention", () => {
  it.each([
    ["à quoi on joue ?", "play"], ["A QUOI ON JOUE CE SOIR", "play"], ["on joue à quoi avec Paul", "play"], ["propose-moi un jeu pour 4", "play"], ["quel jeu pour 3 joueurs", "play"], ["quoi jouer ce soir", "play"],
    ["comment créer une soirée ?", "help"], ["à quoi sert la roulette ?", "help"], ["c'est quoi The Tower", "help"], ["annule la soirée de vendredi 21h", "help"], ["supprime ma soirée", "help"], ["voir mes soirées", "help"],
    ["bonjour", "unknown"], ["asdfghjkl", "unknown"], ["", "unknown"], ["🎮🎮🎮", "unknown"], ["???", "unknown"],
  ])("%s → %s", (text, intent) => expect(parse(text).intent).toBe(intent));

  it("lit le nombre de joueurs", () => {
    expect(parse("à quoi on joue à 4 ce soir").playerCount).toBe(4);
    expect(parse("propose un jeu pour 3 joueurs").playerCount).toBe(3);
    expect(parse("à quoi on joue à 21h").playerCount).toBeNull();
  });
});

describe("assistant — entrées hostiles", () => {
  it("neutralise HTML, mentions et caractères invisibles", () => {
    const text = normalizeText("<script>alert('x')</script> @everyone <@&123456789012345678> \u202Eabc\u0000 `code` [a](http://x)");
    expect(text).not.toMatch(/[<>@`[\]\u0000\u202E]/);
    const found = draft('soirée <img src=x onerror=alert(1)> demain 21h avec @everyone "><script>');
    expect(found).toMatchObject({ date: "2026-12-25", time: "21:00", guestIds: [] });
    expect(JSON.stringify(found)).not.toMatch(/[<>@]/);
  });

  it("répond vite à un très long texte ou à une répétition", () => {
    const started = performance.now();
    for (const text of ["a ".repeat(5000), "avec ".repeat(2000), "21h ".repeat(2500), "vendredi ".repeat(1000), "1".repeat(10_000), "-".repeat(10_000), "é".repeat(10_000)]) parse(text.slice(0, 300));
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe("assistant — recette", () => {
  it.each([
    ["soirée dans 1h30", "2026-12-24 16:30"],
    ["soirée dans 2h15", "2026-12-24 17:15"],
    ["soirée dans 1 h 30", "2026-12-24 16:30"],
    ["soirée dans 1h30min", "2026-12-24 16:30"],
    ["soirée dans 1 heure et demie", "2026-12-24 16:30"],
    ["soirée dans 2 heures et quart", "2026-12-24 17:15"],
  ])("garde les minutes (#1107) : %s", (text, expected) => expect(when(text)).toBe(expected));

  it("avertit au changement d'heure même pour un jour nommé (#1111)", () => {
    const march = draft("soirée le 28 mars 2027 à 2h30", at(2027, 3, 1, 15));
    expect(march).toMatchObject({ date: null, questions: [{ text: expect.stringContaining("n’existe pas") }] });
    expect(draft("soirée le 31 octobre 2027 à 2h30", at(2027, 10, 1, 15))).toMatchObject({ date: null, questions: [{ text: expect.stringContaining("deux fois") }] });
    // La nuit sautée n'est pas proposée non plus comme « la nuit d'après ».
    expect(choices("soirée le 27 mars 2027 à 2h30", at(2027, 3, 1, 15))).toEqual([["2027-03-27 02:30"]]);
  });

  it("« hier » est une date passée, pas un jeu (#1112)", () => {
    for (const text of ["soirée hier 21h", "soirée avant-hier 21h", "soirée hier"]) {
      expect(draft(text), text).toMatchObject({ date: null, notes: [], questions: [{ text: expect.stringContaining("passé") }] });
    }
  });

  it.each([
    ["soirée noël 21h", "2026-12-25 21:00"],
    ["soirée à Noël 21h", "2026-12-25 21:00"],
    ["soirée le soir de Noël 21h", "2026-12-25 21:00"],
    ["soirée veille de Noël 21h", "2026-12-24 21:00"],
    ["soirée réveillon de Noël 21h", "2026-12-24 21:00"],
  ])("comprend Noël (#1112) : %s", (text, expected) => {
    expect(when(text)).toBe(expected);
    expect(draft(text).notes).toEqual([]);
  });

  it.each(["soirée tous les vendredis 21h", "soirée chaque vendredi 21h", "soirée toutes les semaines vendredi 21h"])("dit que la répétition n'est pas gérée (#1112) : %s", (text) => {
    expect(draft(text)).toMatchObject({ date: "2026-12-25", time: "21:00", questions: [], notes: [expect.stringContaining("répétition")] });
  });

  it.each([
    ["soirée pas vendredi mais samedi 21h", "2026-12-26 21:00"],
    ["soirée samedi, pas vendredi, 21h", "2026-12-26 21:00"],
    ["soirée pas ce soir mais demain 21h", "2026-12-25 21:00"],
  ])("écarte le jour refusé (#1112) : %s", (text, expected) => expect(when(text)).toBe(expected));

  it("« pourquoi pas vendredi » et « Paul ne vient pas vendredi » gardent le jour", () => {
    expect(when("soirée pourquoi pas vendredi 21h")).toBe("2026-12-25 21:00");
    expect(draft("soirée Paul ne vient pas vendredi 21h")).toMatchObject({ date: "2026-12-25", guestIds: [] });
  });
});

describe("assistant — jour refusé seul et fêtes (#1167)", () => {
  const days = (text: string, now = THURSDAY) => choices(text, now).map((list) => list.map((choice) => choice.slice(0, 10)));

  it.each(["soirée sauf vendredi 21h", "soirée pas vendredi 21h", "soirée sauf le vendredi"])("demande un autre jour : %s", (text) => {
    expect(draft(text)).toMatchObject({ date: null, gameId: null, notes: [] });
    const [first] = draft(text).questions;
    expect(first).toMatchObject({ kind: "when", text: "Quel jour ?" });
    expect(first.choices.map((c) => c.date)).not.toContain("2026-12-25");
    expect(first.choices.length).toBeGreaterThan(0);
  });

  it("« pas ce soir » ne prépare pas ce soir", () => {
    expect(draft("soirée pas ce soir 21h").date).toBeNull();
    expect(draft("soirée pas ce soir 21h").questions[0].choices.map((c) => c.date)).not.toContain("2026-12-24");
  });

  it("demande quel réveillon, puis quel soir du nouvel an", () => {
    expect(draft("réveillon 21h")).toMatchObject({ date: null, gameId: null, notes: [] });
    expect(days("réveillon 21h")).toEqual([["2026-12-24", "2026-12-31"]]);
    expect(draft("nouvel an 21h")).toMatchObject({ date: null, gameId: null, notes: [] });
    expect(days("nouvel an 21h")).toEqual([["2026-12-31", "2027-01-01"]]);
  });

  it.each([
    ["soirée réveillon du nouvel an 21h", "2026-12-31 21:00"],
    ["soirée de la Saint-Sylvestre 21h", "2026-12-31 21:00"],
    ["soirée veille du jour de l'an 21h", "2026-12-31 21:00"],
    ["soirée le jour de l'an 21h", "2027-01-01 21:00"],
  ])("comprend la fête précisée : %s", (text, expected) => {
    expect(when(text)).toBe(expected);
    expect(draft(text).notes).toEqual([]);
  });

  it("après Noël, « réveillon » est celui du 31", () => {
    expect(when("réveillon 21h", at(2026, 12, 26, 15))).toBe("2026-12-31 21:00");
  });
});

describe("assistant — groupe entier et demande de ne pas créer (#1160)", () => {
  it.each(["avec tout le monde", "avec toute l'équipe", "avec les potes", "avec mes amis", "avec tous", "et invite tout le monde"])("dit qu'il n'invite personne : %s", (text) => {
    const result = draft(`soirée le 05/01/2027 à 21h ${text}`);
    expect(result.guestIds).toEqual([]);
    expect(result.notes).toEqual([expect.stringContaining("une à une")]);
  });

  it.each([
    "ne crée pas de soirée le 05/01/2027 à 21h", "ne pas créer la soirée du 05/01/2027 à 21h", "n'organise rien le 05/01/2027 à 21h",
    "pas de soirée le 05/01/2027 à 21h", "surtout ne prépare aucune soirée le 05/01/2027 à 21h",
  ])("ne laisse rien créer : %s", (text) => {
    expect(draft(text).notes).toContainEqual(expect.stringContaining("ne pas créer"));
  });

  it.each(["soirée avec Paul le 05/01/2027 à 21h", "n'oublie pas de créer la soirée le 05/01/2027 à 21h", "soirée le 05/01/2027 à 21h avec Paul, pas de stress"])("ne doute pas sans raison : %s", (text) => {
    expect(draft(text).notes.join(" ")).not.toMatch(/ne pas créer|tout un groupe/);
  });
});
