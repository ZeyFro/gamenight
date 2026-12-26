// Règles de scripts/import-cards.mjs : validation du fichier de cartes, lecture d'en-tête WebP, garde de cible et calcul
// du plan. Aucune connexion ouverte ici (`runImport` reçoit le client). Mode d'emploi : docs/IMPORT_CARTES.md.
import { readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join, sep } from "node:path";
import { RefusalError, parseTarget } from "./db-migrate-lib.mjs";

export const DEFAULT_FILE = "data/cartes/minecraft.json";
/** Même ordre que l'enum Prisma `CardRarity`. */
export const RARITIES = ["COMMON", "RARE", "EPIC", "LEGENDARY", "MYTHIC", "SUMMIT"];
/** Répartition d'un jeu de 30 cartes (cahier T01) : un écart est un avertissement, jamais une erreur. Les Sommet sont en plus. */
export const EXPECTED_DISTRIBUTION = { COMMON: 14, RARE: 8, EPIC: 4, LEGENDARY: 3, MYTHIC: 1, SUMMIT: 0 };
export const IMAGE_WIDTH = 800;
export const IMAGE_HEIGHT = 1120;
export const IMAGE_MAX_BYTES = 250 * 1024;

// Longueurs des colonnes de `Card` (prisma/schema.prisma).
const CODE_MAX = 80;
const NAME_MAX = 120;
const SET_MAX = 80;

const FIELDS = ["code", "name", "rarity", "set", "number", "quote", "game", "image", "imageAlt", "exclusive"];
/** Clés de `metadata` que l'import gère ; toutes les autres sont conservées telles quelles. */
const MANAGED_METADATA = ["number", "quote", "game", "image", "imageAlt", "exclusive"];

/** Pluriel français, même règle que `src/lib/plural.ts` (TypeScript, non importable d'un script Node). */
export function plural(count, singular, pluralForm = `${singular}s`) {
  return Math.abs(count) >= 2 ? pluralForm : singular;
}

/** Arguments `--nom=valeur` et drapeau `--execute` ; tout le reste est refusé. Dry-run par défaut. */
export function readArgs(argv) {
  const args = { file: DEFAULT_FILE, execute: false, confirm: undefined };
  for (const arg of argv) {
    const match = /^--([a-z-]+)(?:=(.*))?$/.exec(arg);
    const [, name, value] = match ?? [];
    if (name === "execute") {
      if (value !== undefined) throw new RefusalError("--execute est un drapeau sans valeur : l'écrire seul, ou l'omettre");
      args.execute = true;
    } else if (name === "confirm-database" || name === "file") {
      if (!value) throw new RefusalError(`--${name}=<valeur> attend une valeur`);
      if (name === "file") args.file = value;
      else args.confirm = value;
    } else {
      throw new RefusalError(`Argument inconnu : ${arg.split("=")[0]}`);
    }
  }
  return args;
}

/** Base locale uniquement (127.0.0.1 ou localhost), et nom confirmé avant toute écriture. */
export function assertImportTarget(databaseUrl, { execute, confirm }) {
  const target = parseTarget(databaseUrl);
  if (target.host !== "127.0.0.1" && target.host !== "localhost") {
    throw new RefusalError("Hôte refusé : cet import est réservé à une base locale (127.0.0.1 ou localhost). En production, passer par le workflow « Cartes Production ».");
  }
  if (execute && confirm !== target.database) {
    throw new RefusalError("--confirm-database=<nom exact de la base> absent ou différent de la cible");
  }
  return target;
}

/** Format et dimensions d'un WebP d'après ses octets d'en-tête ; `null` si ce n'est pas un WebP lisible ou s'il est tronqué. */
export function readWebp(buffer) {
  if (buffer.length < 30 || buffer.toString("latin1", 0, 4) !== "RIFF" || buffer.toString("latin1", 8, 12) !== "WEBP") return null;
  if (buffer.readUInt32LE(4) + 8 > buffer.length) return null;
  const format = buffer.toString("latin1", 12, 16);
  if (format === "VP8X") {
    return { format, width: buffer.readUIntLE(24, 3) + 1, height: buffer.readUIntLE(27, 3) + 1 };
  }
  if (format === "VP8L") {
    if (buffer[20] !== 0x2f) return null;
    const bits = buffer.readUInt32LE(21);
    return { format, width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (format === "VP8 ") {
    if (buffer.readUIntBE(23, 3) !== 0x9d012a) return null;
    const width = buffer.readUInt16LE(26) & 0x3fff;
    const height = buffer.readUInt16LE(28) & 0x3fff;
    return width && height ? { format: "VP8", width, height } : null;
  }
  return null;
}

/** Contrôle le fichier d'image d'une carte sous `publicDir`. */
function checkImage(image, publicDir) {
  const errors = [];
  const warnings = [];
  // Minuscules, chiffres et tirets seulement : ni `..`, ni antislash, ni paramètre d'URL ne passent.
  if (!/^\/cartes\/[a-z0-9-]+\/[a-z0-9-]+\.webp$/.test(image)) {
    return { errors: ["chemin d'image refusé (attendu : /cartes/<set>/<code>.webp, en minuscules, sans « .. »)"], warnings };
  }
  const path = join(publicDir, ...image.split("/").filter(Boolean));
  const missing = { errors: [`fichier image absent (public${image})`], warnings };
  let stats;
  try {
    // Casse exacte exigée : « MC-001.webp » s'ouvrirait sous Windows mais pas en ligne.
    if (!readdirSync(dirname(path)).includes(basename(path))) return missing;
    stats = statSync(path);
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") return missing;
    throw error;
  }
  if (!stats.isFile()) return missing;
  if (!realpathSync(path).startsWith(realpathSync(join(publicDir, "cartes")) + sep)) {
    return { errors: ["image refusée : le lien sort de public/cartes/"], warnings };
  }
  if (stats.size > IMAGE_MAX_BYTES) {
    errors.push(`image trop lourde (${Math.ceil(stats.size / 1024)} Ko, maximum ${IMAGE_MAX_BYTES / 1024} Ko)`);
  }
  const webp = readWebp(readFileSync(path));
  if (!webp) {
    errors.push("le fichier n'est pas un WebP valide (l'extension ne suffit pas)");
  } else if (webp.width * 7 !== webp.height * 5) {
    errors.push(`dimensions ${webp.width}×${webp.height} : format 5:7 obligatoire (${IMAGE_WIDTH}×${IMAGE_HEIGHT} attendu)`);
  } else if (webp.width !== IMAGE_WIDTH) {
    warnings.push(`image en ${webp.width}×${webp.height} : ${IMAGE_WIDTH}×${IMAGE_HEIGHT} attendu`);
  }
  return { errors, warnings };
}

/** Texte de carte : chaîne sans espace autour ni caractère de contrôle, longueur en caractères (comme PostgreSQL). */
function checkText(card, field, label, { required = true, max } = {}) {
  const value = card[field];
  if (value === undefined && !required) return [];
  if (typeof value !== "string") return [value === undefined ? `${label} manquant (« ${field} »)` : `${label} : texte attendu (« ${field} »)`];
  if (!value.trim()) return required ? [`${label} à remplir (« ${field} »)`] : [];
  const errors = [];
  if (value !== value.trim()) errors.push(`${label} : espace en trop au début ou à la fin (« ${field} »)`);
  if (/\p{Cc}/u.test(value)) errors.push(`${label} : retour à la ligne ou caractère de contrôle interdit (« ${field} »)`);
  if (max && [...value].length > max) errors.push(`${label} trop long : ${[...value].length} caractères, maximum ${max} (« ${field} »)`);
  return errors;
}

/** Lit le JSON (marque d'ordre des octets de Windows tolérée) ; un tableau non vide est exigé. */
export function parseCards(text) {
  let cards;
  try {
    cards = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new RefusalError(`JSON illisible : ${error.message}`);
  }
  if (!Array.isArray(cards) || !cards.length) throw new RefusalError("Le fichier doit contenir un tableau JSON non vide de cartes");
  return cards;
}

/**
 * Valide toutes les cartes et renvoie TOUTES les erreurs, groupées par carte.
 * @returns {{ problems: { label: string, errors: string[] }[], warnings: string[] }}
 */
export function validateCards(cards, { publicDir }) {
  const problems = [];
  const warnings = [];
  const seen = { code: new Map(), number: new Map(), image: new Map() };
  const setCode = cards[0]?.set;

  cards.forEach((card, index) => {
    const position = `carte n° ${index + 1} du fichier`;
    if (typeof card !== "object" || card === null || Array.isArray(card)) {
      problems.push({ label: position, errors: ["objet JSON attendu"] });
      return;
    }
    const codeOk = typeof card.code === "string" && /^[a-z0-9]+-\d{3}$/.test(card.code) && card.code.length <= CODE_MAX;
    const label = codeOk ? card.code : position;
    const errors = [];
    for (const key of Object.keys(card).filter((name) => !FIELDS.includes(name))) {
      errors.push(key === "active" ? "champ « active » interdit : l'import n'active jamais une carte" : `champ inconnu « ${key} » (faute de frappe ?)`);
    }

    if (!codeOk) errors.push(`code invalide : attendu comme « mc-001 », ${CODE_MAX} caractères au plus (« code »)`);
    errors.push(...checkText(card, "name", "nom", { max: NAME_MAX }));
    if (!RARITIES.includes(card.rarity)) errors.push(`rareté inconnue (« rarity ») : ${RARITIES.join(", ")}`);
    if (typeof card.set !== "string" || !/^[a-z0-9-]+$/.test(card.set) || card.set.length > SET_MAX) {
      errors.push(`set invalide : minuscules, chiffres et tirets, ${SET_MAX} caractères au plus (« set »)`);
    } else if (card.set !== setCode) {
      errors.push("set différent de la première carte : un seul set par fichier (« set »)");
    }
    const numberOk = Number.isInteger(card.number) && card.number >= 1 && card.number <= 999;
    if (!numberOk) errors.push("numéro invalide : entier de 1 à 999, sans guillemets (« number »)");
    errors.push(...checkText(card, "quote", "citation", { required: false }));
    errors.push(...checkText(card, "game", "nom du jeu"));
    errors.push(...checkText(card, "imageAlt", "texte alternatif"));
    if (card.exclusive !== undefined && typeof card.exclusive !== "boolean") errors.push("true ou false attendu, sans guillemets (« exclusive »)");
    if (typeof card.image !== "string" || !card.image) {
      errors.push("chemin d'image manquant (« image »)");
    } else {
      const image = checkImage(card.image, publicDir);
      errors.push(...image.errors);
      warnings.push(...image.warnings.map((warning) => `${label} : ${warning}`));
    }

    for (const [field, text] of [["code", "code"], ["number", "numéro"]]) {
      const value = card[field];
      if (value === undefined) continue;
      if (seen[field].has(value)) errors.push(`${text} ${value} déjà utilisé par ${seen[field].get(value)}`);
      else seen[field].set(value, position);
    }
    if (typeof card.image === "string" && card.image) {
      if (seen.image.has(card.image)) warnings.push(`${label} : même image que ${seen.image.get(card.image)}`);
      else seen.image.set(card.image, label);
    }
    if (codeOk && numberOk && Number(card.code.split("-")[1]) !== card.number) {
      warnings.push(`${label} : numéro ${card.number} différent de celui du code`);
    }
    if (errors.length) problems.push({ label, errors });
  });

  // Les Sommet (T02) sont acceptées à part : hors des 30, en nombre libre, et un fichier peut n'en contenir que ça.
  const base = RARITIES.filter((rarity) => rarity !== "SUMMIT");
  const counts = base.map((rarity) => cards.filter((card) => card?.rarity === rarity).length);
  const expected = base.map((rarity) => EXPECTED_DISTRIBUTION[rarity]);
  if (counts.join() !== expected.join() && cards.some((card) => card?.rarity !== "SUMMIT")) {
    warnings.push(`répartition ${counts.join("/")} différente de ${expected.join("/")} (${base.join("/")})`);
  }
  return { problems, warnings };
}

/** Carte du fichier → colonnes de `Card` et clés de `metadata`. Citation vide et exclusivité fausse : aucune clé écrite. */
export function toRow(card) {
  const metadata = { number: card.number, game: card.game, image: card.image, imageAlt: card.imageAlt };
  if (card.quote?.trim()) metadata.quote = card.quote;
  if (card.exclusive === true) metadata.exclusive = true;
  return { code: card.code, name: card.name, rarity: card.rarity, setCode: card.set, metadata };
}

/**
 * Compare le fichier validé aux cartes en base. `active` n'apparaît jamais dans une mise à jour.
 * @param {object[]} cards cartes du fichier, déjà validées
 * @param {{ id: string, code: string, name: string, rarity: string, setCode: string, metadata: unknown }[]} existing
 * @param {Set<string>} ownedIds ids des cartes dont au moins un exemplaire est possédé
 */
export function buildPlan(cards, existing, ownedIds) {
  const byCode = new Map(existing.map((card) => [card.code, card]));
  const plan = { create: [], update: [], unchanged: [], problems: [], absent: [] };
  for (const row of cards.map(toRow)) {
    const current = byCode.get(row.code);
    if (!current) {
      plan.create.push({ ...row, active: false });
      continue;
    }
    const before = current.metadata;
    if (typeof before !== "object" || before === null || Array.isArray(before)) {
      plan.problems.push({ label: row.code, errors: ["metadata en base illisible (objet attendu) : à corriger à la main"] });
      continue;
    }
    const errors = [];
    // Deux jeux ne partagent jamais un code : sinon l'un prendrait la carte (et les exemplaires des joueurs) de l'autre.
    if (current.setCode !== row.setCode) errors.push(`code déjà utilisé par une carte du jeu « ${current.setCode} »`);
    if (ownedIds.has(current.id)) {
      if (current.rarity !== row.rarity) errors.push(`rareté ${current.rarity} → ${row.rarity} refusée : des joueurs possèdent déjà cette carte`);
      if ((before.exclusive === true) !== (row.metadata.exclusive === true)) errors.push("changement d'exclusivité refusé : des joueurs possèdent déjà cette carte");
      // Un nom qui passe d'une carte à une autre = numéros échangés ou décalés : le joueur changerait de carte sans le savoir.
      const source = current.name !== row.name && existing.find((other) => other.code !== row.code && other.name === row.name);
      if (source) errors.push(`des joueurs possèdent cette carte et « ${row.name} » est le nom de ${source.code} : ne pas renuméroter ni échanger les cartes`);
    }
    if (errors.length) {
      plan.problems.push({ label: row.code, errors });
      continue;
    }
    const changed = [
      ...["name", "rarity", "setCode"].filter((field) => current[field] !== row[field]),
      ...MANAGED_METADATA.filter((key) => before[key] !== row.metadata[key]),
    ];
    if (!changed.length) {
      plan.unchanged.push(row.code);
      continue;
    }
    const kept = Object.fromEntries(Object.entries(before).filter(([key]) => !MANAGED_METADATA.includes(key)));
    plan.update.push({
      id: current.id, code: row.code, changed,
      owned: ownedIds.has(current.id),
      renamed: current.name === row.name ? null : [current.name, row.name],
      data: { name: row.name, rarity: row.rarity, setCode: row.setCode, metadata: { ...kept, ...row.metadata } },
    });
  }
  const codes = new Set(cards.map((card) => card.code));
  plan.absent = existing.filter((card) => card.setCode === cards[0].set && !codes.has(card.code)).map((card) => card.code).sort();
  return plan;
}

/**
 * Lit la base, calcule le plan et, avec `execute`, l'applique : le tout dans UNE transaction. Un problème = aucune écriture.
 * Les cartes concernées sont verrouillées avant le calcul (une première obtention, qui référence `Card`, attend la fin).
 * `verify`, facultatif, relit la base après les écritures : s'il lève, tout est annulé. `exact` (production) : une carte du jeu en base
 * mais absente du fichier est une erreur, annoncée dès l'essai.
 * @param {import("@prisma/client").PrismaClient} client
 */
export function runImport(client, cards, { execute, verify, exact = false }) {
  const codes = cards.map((card) => card.code);
  return client.$transaction(async (tx) => {
    if (execute) await tx.$queryRaw`SELECT "id" FROM "Card" WHERE "code" = ANY(${codes}) ORDER BY "code" FOR UPDATE`;
    const existing = await tx.card.findMany({
      where: { OR: [{ code: { in: codes } }, { setCode: cards[0].set }] },
      select: { id: true, code: true, name: true, rarity: true, setCode: true, metadata: true },
    });
    const owned = await tx.cardInventory.findMany({
      where: { cardId: { in: existing.map((card) => card.id) }, quantity: { gt: 0 } },
      select: { cardId: true }, distinct: ["cardId"],
    });
    const plan = buildPlan(cards, existing, new Set(owned.map((row) => row.cardId)));
    if (exact) {
      plan.problems.push(...plan.absent.map((code) => ({ label: code, errors: ["en base mais absente du fichier : remettre ce code dans le fichier, sinon l'import est refusé"] })));
    }
    if (!execute || plan.problems.length) return plan;
    for (const data of plan.create) await tx.card.create({ data });
    for (const { id, data } of plan.update) await tx.card.update({ where: { id }, data });
    await verify?.(tx);
    return plan;
  }, { timeout: 60_000 });
}

/** Liste des erreurs, carte par carte. */
export function formatProblems(problems) {
  const total = problems.reduce((sum, problem) => sum + problem.errors.length, 0);
  return [
    `Erreurs : ${total} sur ${problems.length} ${plural(problems.length, "carte")}`,
    ...problems.map(({ label, errors }) => `  ! ${label} : ${errors.join(" ; ")}`),
  ];
}

/** Rapport créées / mises à jour / inchangées / erreurs. */
export function formatPlan(plan, { execute }) {
  const done = execute && !plan.problems.length;
  const lines = [`${done ? "Créées" : "À créer"} : ${plan.create.length}${plan.create.length ? ` (${plural(plan.create.length, "inactive")})` : ""}`];
  lines.push(...plan.create.map((card) => `  + ${card.code} (${card.rarity}) ${card.name}`));
  lines.push(`${done ? "Mises à jour" : "À mettre à jour"} : ${plan.update.length}`);
  lines.push(...plan.update.map(({ code, changed, renamed, owned }) =>
    `  ~ ${code} : ${changed.join(", ")}${renamed ? ` (« ${renamed[0]} » → « ${renamed[1]} »)` : ""}${owned ? " — ATTENTION : des joueurs possèdent cette carte" : ""}`));
  lines.push(`Inchangées : ${plan.unchanged.length}`);
  if (plan.absent.length) {
    lines.push(`En base mais ${plural(plan.absent.length, "absente")} du fichier (${plural(plan.absent.length, "conservée")}, rien n'est supprimé) : ${plan.absent.join(", ")}`);
  }
  return [...lines, ...(plan.problems.length ? formatProblems(plan.problems) : ["Erreurs : 0"])];
}
