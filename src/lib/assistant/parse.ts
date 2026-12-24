import { expandGameSearchQuery } from "@/lib/game-search-aliases";
import { mentionedDiscordIds, normalizeText, isClose, words } from "./text";
import { parseWhen, type WhenChoice } from "./when";

/** Comprend une phrase simple par règles et mots-clés : aucune IA, aucun appel externe, aucun accès aux données. */
export interface AssistantGame { id: string; name: string }
export interface AssistantMember { id: string; name: string; discordId?: string }
export type AssistantIntent = "help" | "play" | "session" | "unknown";

export interface DraftChoice extends WhenChoice { gameId?: string; guestId?: string }
export interface DraftQuestion { kind: "game" | "guest" | "when"; text: string; choices: DraftChoice[] }
/** Brouillon de soirée : rien n'est créé, tout reste modifiable. */
export interface SessionDraft {
  gameId: string | null;
  date: string | null;
  time: string | null;
  guestIds: string[];
  questions: DraftQuestion[];
  notes: string[];
}
export interface ParsedRequest { intent: AssistantIntent; draft: SessionDraft; playerCount: number | null; unknownNames: string[]; text: string }

const MAX_CHOICES = 6;
/** Mots qui ne désignent jamais un jeu ni une personne. */
const STOP = new Set(("soiree soirees soir session sessions partie parties game games jeu jeux jouer joue jouent jouera joues joueur joueurs on je tu nous vous me m moi toi lui j ai as a au aux en y et ou "
  + "pour sur avec ce cet cette ces se si s c est ca va vas vais allez allons veut veux voudrais voudrait aimerais aimerait peux peut pourrait fait faire fais ferait faut cree creer creez crees prepare preparer prepares organise organiser "
  + "organisez planifie planifier prevois prevoir prevu programme programmer lance lancer propose proposer invite inviter invites ajoute ajouter une un le la les l de des du d mon ma mes ton ta tes son sa ses notre nos votre "
  + "il elle te plait stp svp please salut bonjour bonsoir hello coucou hey yo merci vers environ heure heures h petit petite grosse gros grand grande bon bonne nuit jour jours semaine prochain prochaine qui quoi que qu "
  + "dispo potes pote amis ami copains gens tout toute tous toutes monde equipe famille gamenight assistant date partir entre autour minimum maximum chez dans par ne pas non oui ok alors puis aussi ensemble").split(" "));
const isStop = (word: string) => STOP.has(word) || /^\d{1,2}$/.test(word) || (word.length >= 5 && isClose(word, "soiree"));

const PLAY = /\b(a quoi (on|vous|nous|est ce qu on|jouer|je) ?(peut |pourrait |va |peux )?(jou\w+)?|on joue a quoi|jou\w+ a quoi|on fait quoi|quoi jouer|que jouer|quels? jeux? (on|pour|jouer|a|choisir|lancer|faire|en commun)|(propose|conseille|trouve|suggere|choisis|donne)\w*( moi| nous)? (un|des|quelques|le|nos) jeux?|idees? de jeux?|jeux? (en )?communs?)\b/;
const QUESTION = /\b(comment|pourquoi|c est quoi|qu est ce|a quoi (sert|servent)|ou (est|sont|trouver|voir|puis|je|se)|combien|explique\w*|aide|help|tuto\w*)\b/;
/** Modifier ou annuler n'est jamais une création. */
const MANAGE = /\b(annul|supprim|quitt|modifi|deplac|report|decal|chang)\w*/;
const LISTING = /\b(voir|liste|mes|prochaines?|affiche\w*) (mes |les |des )?(soirees?|sessions?)\b/;
const CREATE = /\b(soirees?|sessions?|parties?|organis\w+|planifi\w+|prevo\w+|prepar\w+|programm\w+|cree\w*|invit\w+|on joue|jouer|on fait)\b/;

export function parseRequest(raw: string, now: Date, games: readonly AssistantGame[], members: readonly AssistantMember[]): ParsedRequest {
  const text = normalizeText(raw);
  const memberWords = new Set(members.flatMap((member) => words(member.name)));
  const questions: DraftQuestion[] = [];

  // 1. Jeux nommés exactement, avant les dates : « 7 Days to Die » ou « Left 4 Dead 2 » contiennent des chiffres.
  const exact = findExactGames(text, games, members);
  // 2. Date et heure.
  const when = parseWhen(exact.rest, now, memberWords);
  // 3. Nombre de joueurs.
  let playerCount: number | null = null;
  const rest = when.rest.replace(/(?<![a-z0-9])(?:(?:a|pour|on est|on sera|on serait|sommes|serons|etre) (\d{1,2})(?: (?:joueurs?|personnes?))?|(\d{1,2}) (?:joueurs?|personnes?))(?![a-z0-9:/])/g, (_match, before, after) => {
    playerCount ??= Number(before ?? after);
    return " | ";
  });

  // 4. Personnes : seulement après « avec » ou « invite », ou mentionnées.
  const people = findPeople(rest, members, mentionedDiscordIds(raw));

  const play = PLAY.test(text) && !/\bgratuits?\b/.test(text);
  const hasGame = exact.games.length > 0;
  const intent: AssistantIntent = !/[\p{L}\p{N}]/u.test(text) && !mentionedDiscordIds(raw).length ? "unknown"
    : MANAGE.test(text) || LISTING.test(text) || (QUESTION.test(text) && !play) ? "help"
    : play ? "play"
    : CREATE.test(text) || text.split(" ").some((word) => word.length >= 5 && isClose(word, "soiree")) || when.found || hasGame ? "session"
    : "unknown";

  // 5. Jeu approché : fautes, nom partiel, abréviation.
  const notes: string[] = [];
  let gameId: string | null = null;
  if (exact.games.length === 1) gameId = exact.games[0].id;
  else if (exact.games.length > 1) questions.push(gameQuestion("Tu parles de plusieurs jeux. Lequel ?", exact.games));
  else {
    const query = people.gameText.split(/[^\p{L}\p{N}]+/u).filter((word) => word && !isStop(word));
    const matches = query.length ? closeGames(query, games) : [];
    if (matches.length === 1) gameId = matches[0].id;
    else if (matches.length > 1) questions.push(gameQuestion("Plusieurs jeux correspondent. Lequel ?", matches));
    else if (query.length) notes.push(`Je ne trouve pas de jeu qui ressemble à « ${query.join(" ").slice(0, 40)} » sur ton serveur.`);
  }
  questions.push(...people.questions);
  if (people.unknown.length) notes.push(`Je ne trouve pas ${people.unknown.map((name) => `« ${name.slice(0, 32)} »`).join(", ")} parmi les joueurs de ton serveur.`);
  questions.push(...when.questions.map((question) => ({ kind: "when" as const, ...question })));
  notes.push(...when.notes);
  return { intent, playerCount, unknownNames: people.unknown, text, draft: { gameId, date: when.date, time: when.time, guestIds: people.ids, questions, notes } };
}

const gameQuestion = (text: string, games: AssistantGame[]): DraftQuestion => ({
  kind: "game", text, choices: games.slice(0, MAX_CHOICES).map((game) => ({ label: game.name, gameId: game.id })),
});

/** Suites de mots de la phrase, la plus longue d'abord. */
function* spans(length: number, longest: number) {
  for (let size = Math.min(length, longest); size > 0; size--) for (let start = 0; start + size <= length; start++) yield [start, start + size] as const;
}

function findExactGames(text: string, games: readonly AssistantGame[], members: readonly AssistantMember[]) {
  const byKey = new Map<string, AssistantGame>();
  let longest = 1;
  for (const game of games) {
    const parts = words(game.name);
    longest = Math.max(longest, parts.length);
    const key = parts.join("");
    if (key && !byKey.has(key)) byKey.set(key, game);
  }
  const memberKeys = new Set(members.map((member) => words(member.name).join("")));
  const tokens = [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((match) => ({ word: match[0], start: match.index, end: match.index + match[0].length }));
  const used = new Set<number>();
  const found = new Map<string, AssistantGame>();
  let rest = text;
  for (const [from, to] of spans(tokens.length, Math.min(longest, 10))) {
    const range = tokens.slice(from, to);
    if (range.some((_, i) => used.has(from + i)) || text.slice(range[0].start, range[range.length - 1].end).includes(",")) continue;
    const key = range.map(({ word }) => word).join("");
    const game = byKey.get(key);
    if (!game || (to - from === 1 && (isStop(key) || key.length < 2))) continue;
    // « avec Rust » : si un joueur porte ce nom, c'est lui.
    if (memberKeys.has(key) && /\b(avec|invite\w*|et)$|,$/.test(text.slice(0, range[0].start).trim())) continue;
    found.set(game.id, game);
    for (let i = from; i < to; i++) used.add(i);
    const { start } = range[0];
    const { end } = range[range.length - 1];
    rest = rest.slice(0, start) + "|".repeat(end - start) + rest.slice(end);
  }
  return { games: [...found.values()], rest: rest.replace(/\|+/g, " | ").replace(/\s+/g, " ").trim() };
}

/** Jeux proches d'un reste de phrase : début ou mot du nom, puis fautes de frappe, sur la plus longue suite de mots possible. */
function closeGames(query: string[], games: readonly AssistantGame[]): AssistantGame[] {
  const index = games.map((game) => ({ game, parts: words(game.name) }));
  for (const [from, to] of spans(Math.min(query.length, 12), 8)) {
    const part = query.slice(from, to);
    const variants = expandGameSearchQuery(part.join(" ")).map(words);
    const isAlias = variants.length > 1;
    const key = part.join("");
    if (key.length < 3 && !isAlias) continue;
    const inName = index.filter(({ parts }) => variants.some((variant) => ` ${parts.join(" ")} `.includes(` ${variant.join(" ")}${part.length > 1 || key.length >= 4 || isAlias ? "" : " "}`)));
    if (inName.length) return shortest(inName.map(({ game }) => game), variants);
    if (key.length < 4) continue;
    const close = index.filter(({ parts }) => isClose(parts.join(""), key));
    if (close.length) return shortest(close.map(({ game }) => game), variants);
  }
  // Un seul mot reconnu à une faute près dans un nom plus long (« compagny » → « Lethal Company »).
  for (const word of query) {
    if (word.length < 5) continue;
    const close = index.filter(({ parts }) => parts.some((part) => part.length >= 5 && isClose(part, word)));
    if (close.length) return shortest(close.map(({ game }) => game), [[word]]);
  }
  return [];
}

function shortest(games: AssistantGame[], variants: string[][]): AssistantGame[] {
  const same = games.filter((game) => variants.some((variant) => words(game.name).join("") === variant.join("")));
  return same.length ? [same[0]] : games.sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name, "fr"));
}

function findPeople(text: string, members: readonly AssistantMember[], mentions: string[]) {
  const ids = new Set<string>();
  const unknown: string[] = [];
  const questions: DraftQuestion[] = [];
  for (const mention of mentions) {
    const member = members.find(({ discordId }) => discordId === mention);
    if (member) ids.add(member.id); else unknown.push("une mention");
  }
  const start = text.search(/(?<![\p{L}\p{N}])(?:avec|invite(?:r|s|z)?)(?![\p{L}\p{N}])/u);
  if (start < 0) return { ids: [...ids], unknown, questions, gameText: text };

  const index = members.map((member) => ({ member, parts: words(member.name) }));
  const byName = (key: string) => index.filter(({ parts }) => parts.join("") === key).map(({ member }) => member);
  let gameText = text.slice(0, start);
  // « avec Paul sur Valheim », « avec Paul pour jouer à Valheim » : la suite parle du jeu.
  const clause = text.slice(start).replace(/^(\S+)/, "").replace(/(?<![\p{L}\p{N}])(?:sur|(?:pour )?(?:jouer|joue|faire)(?: a| au| aux)?)(?![\p{L}\p{N}])([^,|]*)/gu, (_match, game) => { gameText += ` | ${game}`; return " , "; })
    .replace(/(?<![\p{L}\p{N}])(?:avec|invite(?:r|s|z)?)(?![\p{L}\p{N}])/gu, ",");
  const add = (found: AssistantMember[], typed: string) => {
    if (found.length === 1) ids.add(found[0].id);
    else if (found.length > 1) {
      questions.push({ kind: "guest", text: `Plusieurs joueurs correspondent à « ${typed.slice(0, 32)} ». Qui invites-tu ?`, choices: found.slice(0, MAX_CHOICES).map(({ id, name }) => ({ label: name, guestId: id })) });
    } else if (!unknown.includes(typed)) unknown.push(typed);
  };
  for (const segment of clause.split(/[,|]/)) {
    let left = segment.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    // Noms entiers d'abord (« Max et Lili » peut être un pseudo), puis mot à mot.
    for (const [from, to] of spans(left.length, 6)) {
      const range = left.slice(from, to);
      if (range.includes("")) continue;
      const key = range.join("");
      if (range.length === 1 && isStop(key)) continue;
      const found = byName(key);
      if (!found.length) continue;
      add(found, range.join(" "));
      left = left.map((word, i) => (i >= from && i < to ? "" : word));
    }
    for (const word of left) {
      if (!word || isStop(word)) continue;
      const begins = index.filter(({ parts }) => word.length >= 2 && (parts.some((part) => part.startsWith(word)) || parts.join("").startsWith(word)));
      const found = begins.length ? begins : index.filter(({ parts }) => [...parts, parts.join("")].some((part) => part.length >= 4 && isClose(part, word)));
      add(found.map(({ member }) => member), word);
    }
  }
  return { ids: [...ids], unknown, questions, gameText };
}
