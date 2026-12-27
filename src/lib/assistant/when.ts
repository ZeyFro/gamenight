import { TONIGHT_END_HOUR } from "@/lib/tonight-rules";
import { formatDateTimeFr, formatDateFr, parseDateAndTime, sameUtcDate, toDateInputValue, toTimeInputValue, toWallClock, wallClockToInstant } from "@/lib/wallclock";
import { isClose } from "./text";

/**
 * Date et heure d'une phrase, en heure de Paris (« horloge murale », comme toutes les soirées). Règles pures : `now` est toujours reçu.
 * Un doute (date passée, minuit passé, « vendredi prochain », heure inexistante…) devient une question avec des choix, jamais une supposition.
 */
export interface WhenChoice { label: string; date?: string; time?: string }
export interface WhenQuestion { text: string; choices: WhenChoice[] }
export interface WhenResult {
  date: string | null;
  time: string | null;
  questions: WhenQuestion[];
  notes: string[];
  /** La phrase, ce qui a été compris remplacé par `|`. */
  rest: string;
  found: boolean;
}

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
/** Même délai minimal que `resolveSessionSchedule`. */
const LEAD_MS = 30 * MINUTE_MS;
const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
const NUMBERS: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, quinze: 15 };
const SPOKEN_HOURS: [RegExp, string][] = [
  [/\bvingt et une? heures?\b/g, "21 h"], [/\bvingt deux heures?\b/g, "22 h"], [/\bvingt trois heures?\b/g, "23 h"],
  [/\bvingt heures?\b/g, "20 h"], [/\bdix neuf heures?\b/g, "19 h"], [/\bdix huit heures?\b/g, "18 h"],
];
const W = `(${DAYS.join("|")})`;
const M = "(janvier|janv|fevrier|fevr|fev|mars|avril|avr|mai|juin|juillet|juil|aout|septembre|sept|octobre|oct|novembre|nov|decembre|dec)";
const N = `(\\d{1,4}|${Object.keys(NUMBERS).join("|")})`;
const HOUR = "(\\d{1,4})(?: ?(?:h|heures?)(?: ?([0-9]{2})(?!\\d)| (et demie?|et quart))?|:(\\d{2}))(?![a-z0-9])";

const A_DAY = `(?:(?:ce |le )?(?:${DAYS.join("|")})|apres demain|demain|ce soir)(?![a-z])`;
const NEGATION = "(?<!(?:pourquoi|est ce|vien[a-z]*|est|sera|peut|peux|dispo) )(?:pas|sauf)";
const NOT_THAT_DAY = new RegExp(`(?<![a-z])${NEGATION} ${A_DAY},? mais(?= ${A_DAY})`, "g");
const THAT_DAY_NOT = new RegExp(`(?<![a-z])(${A_DAY}(?: [0-9h: ]+)?),? (?:mais |et )?${NEGATION} ${A_DAY}`, "g");
/** Jour refusé sans autre jour à la place (« sauf vendredi ») : il faut demander. */
const REFUSED_DAY = new RegExp(`(?<![a-z])${NEGATION} (${A_DAY})`, "g");
const REPEATED = new RegExp(`(?<![a-z])(?:(?:tous les|toutes les|chaque) (?:(${DAYS.join("|")})s?|soirs?|jours?|semaines?|week ?ends?|mois)|hebdo(?:madaire)?)(?![a-z])`, "g");
const REPEAT_NOTE = "Je ne gère pas la répétition : je prépare une seule soirée. Pour la répéter, passe par « Nouvelle soirée ».";
/** « dans 1h30 », « dans 2 heures et quart » : seulement après des heures. */
const EXTRA_MINUTES = "(?:(?<=h|heure|heures)(?: ?([0-5][0-9])(?! ?(?:h|:|[0-9]|joueurs?|personnes?))(?: ?(?:minutes?|mins?|mn))?| (et demie?|et quart)))?";
const day = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
const addDays = (date: Date, count: number) => new Date(date.getTime() + count * DAY_MS);
const at = (date: Date, minutes: number) => new Date(day(date).getTime() + minutes * MINUTE_MS);
/** Jour réel du calendrier, sinon `null` (31 février). */
function calendarDay(year: number, month: number, dayOfMonth: number): Date | null {
  const date = new Date(Date.UTC(year, month, dayOfMonth));
  return date.getUTCMonth() === month && date.getUTCDate() === dayOfMonth ? date : null;
}
const count = (raw: string) => NUMBERS[raw] ?? Number(raw);
const hourLabel = (minutes: number) => `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, "0")}` : ""}`;
const full = (date: Date): WhenChoice => ({ label: formatDateTimeFr(date), date: toDateInputValue(date), time: toTimeInputValue(date) });
const onlyDay = (date: Date, today: Date): WhenChoice => ({
  label: `${formatDateFr(date)}${sameUtcDate(date, today) ? " (aujourd’hui)" : ""}`, date: toDateInputValue(date),
});
const onlyTime = (minutes: number): WhenChoice => ({ label: hourLabel(minutes), time: toTimeInputValue(new Date(minutes * MINUTE_MS)) });
/** Prochain `weekday` à partir de `from` compris. */
const nextWeekday = (from: Date, weekday: number) => addDays(from, (weekday - from.getUTCDay() + 7) % 7);

interface DayFound {
  /** Plusieurs jours : il faut demander. */
  days: Date[];
  why?: string;
  /** « ce soir », « cette nuit » : une petite heure tombe après minuit. */
  tonight?: boolean;
  weekday?: boolean;
  /** « dans 2 h » fixe aussi l'heure. */
  exact?: Date;
}

/** Corrige « vendrdi », « demian », « 2main » sans toucher aux mots protégés (noms de joueurs). */
function fixTypos(text: string, protectedWords: ReadonlySet<string>): string {
  return text.split(" ").map((word) => {
    if (word === "2main" || word === "2m1") return "demain";
    if (word === "ajd" || word === "auj") return "aujourd hui";
    if (word.length < 5 || protectedWords.has(word)) return word;
    return [...DAYS, "demain", "minuit"].find((known) => known === word || (isClose(known, word) && known[0] === word[0])) ?? word;
  }).join(" ");
}

export function parseWhen(input: string, now: Date, protectedWords: ReadonlySet<string> = new Set()): WhenResult {
  const today = day(now);
  let text = ` ${fixTypos(input, protectedWords)} `;
  for (const [spoken, digits] of SPOKEN_HOURS) text = text.replace(spoken, digits);
  text = text.replace(/(?<![a-z0-9])cet? (?=(?:aprem|apres midi|midi|matin)(?![a-z]))/g, "aujourd hui ");
  // « pas vendredi mais samedi », « samedi, pas vendredi » : le jour refusé disparaît. « Paul ne vient pas vendredi » garde le sien.
  text = text.replace(NOT_THAT_DAY, " | ").replace(THAT_DAY_NOT, "$1 | ");
  const refusedDays: ((date: Date) => boolean)[] = [];
  text = text.replace(REFUSED_DAY, (_match, refused: string) => {
    const weekday = DAYS.findIndex((name) => refused.endsWith(name));
    const offset = refused === "apres demain" ? 2 : refused === "demain" ? 1 : 0;
    refusedDays.push(weekday >= 0 ? (date) => date.getUTCDay() === weekday : (date) => sameUtcDate(date, addDays(today, offset)));
    return " | ";
  });
  let repeated = false;
  text = text.replace(REPEATED, (_match, weekdayName: string | undefined) => { repeated = true; return weekdayName ? ` ${weekdayName} ` : " | "; });
  const found: DayFound[] = [];
  const invalid: string[] = [];
  const take = (pattern: string, read: (match: RegExpMatchArray) => DayFound | string | null) => {
    text = text.replace(new RegExp(`(?<![a-z0-9/:-])${pattern}(?![a-z0-9/:])`, "g"), (...args) => {
      const groups = args.slice(0, args.findIndex((arg) => typeof arg === "number")) as unknown as RegExpMatchArray;
      const result = read(groups);
      if (result === null) return groups[0];
      if (typeof result === "string") invalid.push(result); else found.push(result);
      return " | ";
    });
  };
  /** Jour et mois : l'année donnée, sinon la prochaine occurrence ; une date passée de peu est demandée. */
  const dated = (dayOfMonth: number, month: number, rawYear: string | undefined, weekdayName: string | undefined): DayFound | string => {
    const year = rawYear ? Number(rawYear.length === 2 ? `20${rawYear}` : rawYear) : now.getUTCFullYear();
    const date = month >= 0 && month < 12 ? calendarDay(year, month, dayOfMonth) : null;
    const next = !rawYear && month >= 0 && month < 12 ? calendarDay(year + 1, month, dayOfMonth) : null;
    if (!date && !next) return "Cette date n’existe pas.";
    let resolved = date ?? next!;
    if (date && next && date < today) {
      if (today.getTime() - date.getTime() < 60 * DAY_MS) return { days: [next], why: `Le ${formatDateFr(date)} est déjà passé.` };
      resolved = next;
    }
    const weekday = weekdayName ? DAYS.indexOf(weekdayName) : -1;
    if (weekday >= 0 && resolved.getUTCDay() !== weekday) {
      return { days: [resolved, nextWeekday(today, weekday)], why: `Le ${dayOfMonth} ne tombe pas un ${weekdayName}.` };
    }
    return { days: [resolved] };
  };
  const monthIndex = (name: string) => MONTHS.findIndex((month) => month.startsWith(name.slice(0, name.startsWith("jui") ? 4 : 3)));

  take(`dans ${N} ?(minutes?|mins?|h|heures?|jours?|j|semaines?|mois)${EXTRA_MINUTES}`, ([, raw, unit, digits, spoken]) => {
    const amount = count(raw);
    const extra = digits ? Number(digits) : spoken ? (spoken.includes("quart") ? 15 : 30) : 0;
    if (/^(m(?!ois)|h)/.test(unit)) {
      // Une durée se compte en temps réel : juste même pendant la nuit du changement d'heure.
      const exact = toWallClock(new Date(wallClockToInstant(now).getTime() + (amount * (unit[0] === "h" ? 60 : 1) + extra) * MINUTE_MS));
      return { days: [day(exact)], exact };
    }
    if (unit === "mois") {
      const lastDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + amount + 1, 0));
      lastDay.setUTCDate(Math.min(now.getUTCDate(), lastDay.getUTCDate()));
      return { days: [lastDay] };
    }
    return { days: [addDays(today, amount * (unit.startsWith("s") ? 7 : 1))] };
  });
  take(`(?:${W} )?(?:le )?(\\d{4})-(\\d{1,2})-(\\d{1,2})`, ([, name, y, m, d]) => dated(Number(d), Number(m) - 1, y, name));
  take(`(?:${W} )?(?:le )?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?`, ([, name, d, m, y]) => dated(Number(d), Number(m) - 1, y, name));
  take(`(?:${W} )?(?:le )?(\\d{1,2}|1er|premier) ${M}(?: (\\d{4}))?`, ([, name, d, m, y]) => dated(d === "premier" ? 1 : parseInt(d, 10), monthIndex(m), y, name));
  take(`(?:${W} |le |${W} le )(\\d{1,2}|1er)(?! ?(?:h|heures?|:|-|joueurs?|personnes?)(?![a-z]))`, ([, before, beforeLe, raw]) => {
    const name = before ?? beforeLe;
    const wanted = parseInt(raw, 10);
    if (wanted < 1 || wanted > 31) return "Cette date n’existe pas.";
    // Jour du mois : le prochain qui existe.
    const next = Array.from({ length: 62 }, (_, i) => addDays(today, i)).find((date) => date.getUTCDate() === wanted)!;
    if (name && next.getUTCDay() !== DAYS.indexOf(name)) return { days: [next, nextWeekday(today, DAYS.indexOf(name))], why: `Le ${wanted} ne tombe pas un ${name}.` };
    return { days: [next] };
  });
  take(`(?:${W} )?(?:le |a |pour )?(?:(veille|reveillon|soir|jour) de )?noel`, ([phrase, name, which]) => {
    // Un joueur nommé Noël : seul « à Noël », « le jour de Noël »… désigne alors la fête.
    if (protectedWords.has("noel") && !/(?:^| )(?:a|pour|de) noel$/.test(phrase)) return null;
    return dated(which === "veille" || which === "reveillon" ? 24 : 25, 11, undefined, name);
  });
  // Fêtes de fin d'année. « Réveillon » seul et « nouvel an » désignent deux soirs : on demande lequel.
  const feast = (dates: Date[], why: string): DayFound => ({ days: dates.filter((date) => date >= today), why });
  const year = today.getUTCFullYear();
  const newYearsDay = today.getUTCMonth() === 0 && today.getUTCDate() === 1;
  const eve = new Date(Date.UTC(year, 11, 31));
  take(`(?:${W} )?(?:le |la |au |a |pour (?:le |la )?)?(?:(reveillon|veille|soir|jour) (?:de |du |d )?(?:la |le )?)?(saint sylvestre|nouvel an|jour de l an)`, ([, name, which, feastName]) => {
    if (feastName === "saint sylvestre" || which === "reveillon" || which === "veille") return dated(31, 11, undefined, name);
    if (which === "jour" || feastName === "jour de l an") return dated(1, 0, undefined, name);
    return newYearsDay ? { days: [today] } : feast([eve, new Date(Date.UTC(year + 1, 0, 1))], "Nouvel an : le soir du 31 ou le 1er janvier ?");
  });
  take(`(?:${W} )?(?:le |au |pour (?:le )?)?reveillon`, () => {
    const days = feast([new Date(Date.UTC(year, 11, 24)), eve], "Quel réveillon : Noël ou le nouvel an ?");
    return days.days.length > 1 ? days : { days: days.days };
  });
  take(`${W} en huit`, ([, name]) => ({ days: [addDays(nextWeekday(addDays(today, 1), DAYS.indexOf(name)), 7)] }));
  const monday = addDays(today, 7 - ((today.getUTCDay() + 6) % 7));
  take(`(?:${W} )?(?:de )?(?:la )?semaine prochaine(?: ${W})?`, ([, before, after]) => {
    const name = before ?? after;
    return name ? { days: [nextWeekday(monday, DAYS.indexOf(name))] } : { days: [4, 5].map((offset) => addDays(monday, offset)), why: "Quel jour, la semaine prochaine ?" };
  });
  take(`(?:ce |le )?(?:week ?end|we)( prochain)?`, ([, next]) => {
    const saturday = nextWeekday(next ? monday : today.getUTCDay() === 0 ? addDays(today, -1) : today, 6);
    return { days: [saturday, addDays(saturday, 1)].filter((date) => date >= today), why: "Quel jour du week-end ?" };
  });
  take(`(?:le )?${W} prochain`, ([, name]) => {
    const next = nextWeekday(addDays(today, 1), DAYS.indexOf(name));
    return { days: [next, addDays(next, 7)], why: `« ${name[0].toUpperCase()}${name.slice(1)} prochain », c’est lequel ?`, weekday: true };
  });
  take(`(ce |le )?${W}`, ([, article, name]) => {
    const next = nextWeekday(today, DAYS.indexOf(name));
    const isToday = sameUtcDate(next, today) && article !== "ce ";
    return { days: isToday ? [next, addDays(next, 7)] : [next], why: isToday ? `On est déjà ${name}. Aujourd’hui ou dans une semaine ?` : undefined, weekday: true };
  });
  take("(avant )?hier", ([, before]) => ({ days: [addDays(today, before ? -2 : -1)] }));
  const smallHours = now.getUTCHours() < TONIGHT_END_HOUR;
  take("(?:apres|apre) demain", () => ({ days: [addDays(today, 2)] }));
  take("demain", () => ({
    days: smallHours ? [today, addDays(today, 1)] : [addDays(today, 1)],
    why: smallHours ? "Il est minuit passé : « demain », c’est quel jour ?" : undefined,
  }));
  take("(?:ce soir|cette nuit|tonight)", () => ({ days: [today], tonight: true }));
  take("aujourd ?hui", () => ({ days: [today] }));

  // --- Heure ---
  const evening = /(?<![a-z])(?:soir|nuit)(?![a-z])/.test(input);
  const morning = /(?<![a-z])(?:mat|matin)(?![a-z])/.test(input);
  const afternoon = /(?<![a-z])(?:aprem|apres midi)(?![a-z])/.test(input);
  const qualified = morning || afternoon || /(?<![a-z])soir(?![a-z])/.test(input);
  const times: number[] = [];
  let lastEnd = -1;
  text = text.replace(new RegExp(`(?<![a-z0-9/:])(?:((?<!apres )midi|minuit)(?: (et demie?|et quart|\\d{2})(?!\\d))?|${HOUR})(?![a-z0-9])`, "g"), (match, named, namedMinutes, hours, minutes, spoken, colon, offset: number, source: string) => {
    // « de 21 h à 23 h » : seul le début compte.
    const range = lastEnd >= 0 && /^\s*(?:a|-|jusqu a)?\s*$/.test(source.slice(lastEnd, offset)) && source.slice(lastEnd, offset).trim() !== "";
    lastEnd = offset + match.length;
    if (range) return " | ";
    const half = spoken ?? namedMinutes;
    const minute = half?.startsWith("et") ? (half.includes("quart") ? 15 : 30) : Number(minutes ?? colon ?? half ?? 0);
    let hour = named ? (named === "midi" ? 12 : 0) : Number(hours);
    if (hour === 24 && minute === 0) hour = 0;
    if (hour > 23 || minute > 59) { invalid.push(`${hour} h${minute ? ` ${String(minute).padStart(2, "0")}` : ""} n’existe pas.`); return " | "; }
    if (!named && /(?<![a-z])soir(?![a-z])/.test(input) && hour >= 5 && hour <= 11) hour += 12;
    if (!named && afternoon && hour >= 1 && hour <= 7) hour += 12;
    times.push(hour * 60 + minute);
    return " | ";
  });
  // Les restes de mots de date ne sont ni un jeu ni une personne.
  text = text.replace(/(?<![a-z0-9])(?:du |au |de l |en |dans la |a |vers |pour )?(?:soir|nuit|mat|matin|aprem|apres midi)(?![a-z0-9])/g, " | ");

  const uniqueDays = [...new Map(found.flatMap((item) => item.days).map((date) => [date.getTime(), date])).values()].sort((a, b) => a.getTime() - b.getTime());
  const uniqueTimes = [...new Set(times)];
  const base = { rest: text.replace(/\s+/g, " ").trim(), found: found.length > 0 || times.length > 0 || invalid.length > 0 || refusedDays.length > 0 };
  const questions: WhenQuestion[] = [];
  const notes: string[] = repeated ? [REPEAT_NOTE] : [];
  const ask = (question: string, choices: WhenChoice[]): WhenResult => ({ ...base, date: null, time: null, notes, questions: [{ text: question, choices }] });
  const usual = (morning ? [9, 10, 11] : afternoon ? [14, 15, 16, 17] : [19, 20, 21, 22]).map((hour) => hour * 60);
  const timeChoices = (date: Date | null) => usual.filter((minutes) => !date || at(date, minutes).getTime() - now.getTime() >= LEAD_MS).map(onlyTime);

  const exact = found.length === 1 ? found[0].exact : undefined;
  let minutes: number | null = uniqueTimes.length === 1 && !invalid.length ? uniqueTimes[0] : null;
  const only = uniqueDays.length === 1 ? uniqueDays[0] : null;
  const [first] = found;

  if (exact && !times.length) minutes = exact.getUTCHours() * 60 + exact.getUTCMinutes();
  // « 9 h » : matin ou soir ? Une seule des deux est encore possible : on la prend et on le dit.
  let halfDay: WhenQuestion | null = null;
  if (minutes !== null && !exact && !qualified && minutes >= 5 * 60 && minutes < 12 * 60) {
    const target = only ?? (uniqueDays.length ? null : today);
    const options = [minutes, minutes + 12 * 60].filter((value) => !target || at(target, value).getTime() - now.getTime() >= LEAD_MS);
    if (options.length === 1) {
      minutes = options[0];
      notes.push(`J’ai compris ${hourLabel(minutes)}.`);
    } else if (options.length === 2) {
      halfDay = { text: `${hourLabel(minutes)} du matin ou ${hourLabel(minutes + 12 * 60)} ?`, choices: options.map(onlyTime) };
      minutes = null;
    }
  }

  // --- Jour ---
  let date: Date | null = only;
  if (invalid.some((message) => message.startsWith("Cette date"))) date = null;
  if (only && first.tonight && minutes !== null && minutes < 5 * 60 && at(today, minutes) <= now) date = addDays(today, 1);
  else if (only && !first.tonight && !exact && evening && minutes !== null && minutes < 5 * 60 && qualified && !morning) date = addDays(only, 1);

  if (invalid.length) {
    const wrongDate = invalid.find((message) => message.startsWith("Cette date"));
    if (wrongDate) questions.push({ text: `${wrongDate} Quel jour ?`, choices: dayChoices(today, now) });
    if (invalid.some((message) => message !== wrongDate)) questions.push({ text: `${invalid.find((message) => message !== wrongDate)} À quelle heure ?`, choices: timeChoices(date) });
    if (!wrongDate && !date && uniqueDays.length !== 1) questions.unshift(daysQuestion(uniqueDays, found, null, today, now));
    return { ...base, notes, questions, date: date ? toDateInputValue(date) : null, time: minutes === null ? null : onlyTime(minutes).time! };
  }

  if (!found.length && refusedDays.length) {
    const choices = dayChoices(today, now).filter((choice) => {
      const value = new Date(`${choice.date}T00:00:00Z`);
      return !refusedDays.some((refused) => refused(value)) && (minutes === null || at(value, minutes).getTime() - now.getTime() >= LEAD_MS);
    });
    questions.push({ text: "Quel jour ?", choices });
  } else if (!found.length && minutes !== null) {
    const next = at(minutes < 5 * 60 && at(today, minutes) <= now ? addDays(today, 1) : today, minutes);
    if (next.getTime() - now.getTime() < LEAD_MS) return ask(next <= now ? `${hourLabel(minutes)} est déjà passé aujourd’hui. Quel jour ?` : tooClose, [1, 2].map((offset) => full(addDays(next, offset))));
    date = day(next);
    notes.push("Pas de jour dans ta phrase : j’ai pris le prochain possible.");
  } else if (!date) {
    // Plusieurs jours possibles : ceux qui sont déjà passés à cette heure ne sont pas proposés.
    const possible = uniqueDays.filter((value) => (minutes === null ? value >= today : at(value, minutes).getTime() - now.getTime() >= LEAD_MS));
    if (possible.length === 1 && found.length === 1) {
      date = possible[0];
      notes.push(`J’ai pris le ${formatDateFr(date)}.`);
    } else {
      questions.push(daysQuestion(possible, found, minutes, today, now));
    }
  } else if (first.why && found.length === 1) {
    return ask(first.why, first.days.map((value) => (minutes === null ? onlyDay(value, today) : full(at(value, minutes)))));
  }

  if (uniqueTimes.length > 1) questions.push({ text: "Tu donnes plusieurs heures. Laquelle ?", choices: uniqueTimes.map(onlyTime) });
  else if (halfDay) questions.push(halfDay);
  else if (minutes === null && base.found) {
    const choices = timeChoices(date);
    questions.push({ text: "À quelle heure ?", choices });
  } else if (minutes === null) questions.push({ text: "À quelle heure ?", choices: timeChoices(null) });

  if (date && minutes !== null) {
    const chosen = at(date, minutes);
    const left = chosen.getTime() - now.getTime();
    if (left < 0) {
      const choices = first?.weekday ? [full(addDays(chosen, 7))] : [full(at(chosen <= addDays(today, -1) ? today : addDays(today, 1), minutes)), full(at(addDays(today, 2), minutes))];
      return ask("Ce moment est déjà passé. Tu voulais dire…", choices.filter((choice) => parseDateAndTime(choice.date!, choice.time!).getTime() - now.getTime() >= LEAD_MS));
    }
    if (left < LEAD_MS) {
      const soon = new Date(Math.ceil((now.getTime() + LEAD_MS + 5 * MINUTE_MS) / (15 * MINUTE_MS)) * 15 * MINUTE_MS);
      return ask(tooClose, [full(soon), full(new Date(soon.getTime() + 60 * MINUTE_MS)), full(addDays(chosen, 1))]);
    }
    if (left > 366 * DAY_MS) return ask("C’est dans plus d’un an. Choisis une date plus proche.", dayChoices(today, now));
    const jump = clockChange(chosen);
    if (jump) return ask(jump, [full(new Date(chosen.getTime() - 60 * MINUTE_MS)), full(new Date(chosen.getTime() + 60 * MINUTE_MS))]);
    // Petite heure d'un jour nommé : la nuit d'avant ou celle d'après ?
    if (!exact && found.length && !first.tonight && minutes < 5 * 60 && !(evening && qualified && !morning)) {
      return ask(`${minutes === 0 ? "Minuit" : hourLabel(minutes)}, c’est quelle nuit ?`, [chosen, addDays(chosen, 1)].filter((value) => !clockChange(value)).map((value) => ({
        ...full(value), label: `Nuit de ${DAYS[addDays(value, -1).getUTCDay()]} à ${DAYS[value.getUTCDay()]} : ${formatDateTimeFr(value)}`,
      })));
    }
  } else if (date && date < today) {
    return ask("Cette date est déjà passée. Quel jour ?", dayChoices(today, now));
  } else if (date && date.getTime() - today.getTime() > 366 * DAY_MS) {
    return ask("C’est dans plus d’un an. Choisis une date plus proche.", dayChoices(today, now));
  }
  return { ...base, notes, questions, date: date ? toDateInputValue(date) : null, time: minutes === null ? null : onlyTime(minutes).time! };
}

const tooClose = "C’est trop proche : il faut au moins 30 minutes pour voter. Plutôt…";

function dayChoices(today: Date, now: Date): WhenChoice[] {
  const soon = now.getUTCHours() < 22 ? [today] : [];
  return [...new Map([...soon, addDays(today, 1), nextWeekday(addDays(today, 1), 5), nextWeekday(addDays(today, 1), 6)].map((date) => [date.getTime(), onlyDay(date, today)])).values()];
}

function daysQuestion(days: Date[], found: DayFound[], minutes: number | null, today: Date, now: Date): WhenQuestion {
  if (!days.length) return { text: found.length ? "Ce moment est déjà passé. Quel jour ?" : "Quel jour ?", choices: dayChoices(today, now) };
  return {
    text: found.length === 1 && found[0].why ? found[0].why : "Tu donnes plusieurs jours. Lequel ?",
    choices: days.slice(0, 6).map((date) => (minutes === null ? onlyDay(date, today) : full(at(date, minutes)))),
  };
}

/** Nuit du changement d'heure : l'heure sautée n'existe pas, l'heure rejouée existe deux fois. */
function clockChange(wall: Date): string | null {
  const instant = wallClockToInstant(wall);
  if (toWallClock(instant).getTime() !== wall.getTime()) return "Cette heure n’existe pas : on change d’heure cette nuit-là. Plutôt…";
  const twice = [-60, 60].some((shift) => toWallClock(new Date(instant.getTime() + shift * MINUTE_MS)).getTime() === wall.getTime());
  return twice ? "Cette heure existe deux fois : on change d’heure cette nuit-là. Plutôt…" : null;
}
