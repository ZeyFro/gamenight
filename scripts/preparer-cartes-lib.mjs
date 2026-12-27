// Prépare un jeu de cartes à partir d'un dossier (images + tableau CSV) : voir docs/AJOUTER_DES_CARTES.md.
// Aucune base ici. Tout est contrôlé AVANT la première écriture : au moindre refus, rien ne change.
// `sharp` est celui que Next installe déjà ; il n'est chargé que par ce script (aucune dépendance ajoutée).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { GAMES, findGame } from "./cards-games.mjs";
import { RefusalError } from "./db-migrate-lib.mjs";
import { IMAGE_HEIGHT, IMAGE_MAX_BYTES, IMAGE_WIDTH, formatProblems, plural, validateCards } from "./import-cards-lib.mjs";

const COLUMNS = ["numero", "nom", "rarete", "citation", "description"];
const RARITY_NAMES = { commune: "COMMON", rare: "RARE", epique: "EPIC", legendaire: "LEGENDARY", mythique: "MYTHIC", sommet: "SUMMIT" };
const LABELS = { COMMON: "Commune", RARE: "Rare", EPIC: "Épique", LEGENDARY: "Légendaire", MYTHIC: "Mythique", SUMMIT: "Sommet" };
/** Fichiers posés par le système ou par ce script : ignorés. */
const IGNORED = /^\.|^thumbs\.db$|^desktop\.ini$|\.(csv|html)$/i;

const fold = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

/** Excel français enregistre en UTF-8, en « Windows » ou en UTF-16 selon le choix : les trois sont lus. */
export function decodeTable(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder("utf-16le").decode(buffer);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
}

/** CSV à point-virgule, virgule ou tabulation (deviné sur la première ligne), guillemets compris. */
export function parseCsv(text) {
  const header = text.slice(0, text.search(/[\r\n]|$/));
  const separator = [";", "\t", ","].find((candidate) => header.includes(candidate)) ?? ";";
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[index + 1] === '"') cell += text[(index += 1)];
      else quoted = false;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === separator) { row.push(cell); cell = ""; }
    else if (char === "\n") { rows.push([...row, cell]); row = []; cell = ""; }
    else if (char !== "\r") cell += char;
  }
  if (cell !== "" || row.length) rows.push([...row, cell]);
  return rows;
}

/** Lignes du tableau : `{ line, numero, nom, rarete, citation, description }`, lignes vides sautées. */
function readTable(folder, files) {
  const tables = files.filter((file) => /\.csv$/i.test(file));
  if (tables.length !== 1) throw new RefusalError(tables.length ? `plusieurs tableaux dans le dossier (${tables.join(", ")}) : n'en garder qu'un` : "aucun tableau .csv dans le dossier (modèle : docs/modeles/cartes-modele.csv)");
  const [header = [], ...rows] = parseCsv(decodeTable(readFileSync(join(folder, tables[0]))).replace(/^\uFEFF/, ""));
  const names = header.map(fold);
  const missing = COLUMNS.filter((column) => !names.includes(column));
  if (missing.length) throw new RefusalError(`${tables[0]} : colonne absente (${missing.join(", ")}). La première ligne doit être : ${COLUMNS.join(";")}`);
  return rows
    .map((cells, index) => ({ line: index + 2, ...Object.fromEntries(COLUMNS.map((column) => [column, (cells[names.indexOf(column)] ?? "").trim()])) }))
    .filter((row) => COLUMNS.some((column) => row[column]));
}

/** Images du dossier par numéro (début du nom de fichier). */
function readImages(files, errors) {
  const images = new Map();
  for (const file of files.filter((name) => !IGNORED.test(name))) {
    const match = /^(\d{1,3})(?!\d)/.exec(file);
    if (!/\.(png|jpe?g)$/i.test(file)) errors.push(`${file} : mauvais format, seuls les PNG et les JPG sont acceptés`);
    else if (!match || !Number(match[1])) errors.push(`${file} : le nom doit commencer par le numéro de la carte (ex. « 07.png » ou « 07 le mineur.jpg »)`);
    else if (images.has(Number(match[1]))) errors.push(`image en doublon pour le numéro ${Number(match[1])} : ${images.get(Number(match[1]))} et ${file}`);
    else images.set(Number(match[1]), file);
  }
  return images;
}

/** Contrôles du tableau contre les images ; les textes et la répartition sont vérifiés ensuite par `validateCards`. */
function checkRows(rows, images, errors) {
  const seen = { numero: new Map(), nom: new Map() };
  for (const row of rows) {
    const at = `ligne ${row.line}`;
    const number = /^\d{1,3}$/.test(row.numero) ? Number(row.numero) : 0;
    if (!number) errors.push(`${at} : numéro « ${row.numero} » invalide (un nombre de 1 à 999)`);
    for (const column of ["nom", "rarete", "description"]) if (!row[column]) errors.push(`${at} : ${column === "nom" ? "nom" : column === "rarete" ? "rareté" : "description"} à remplir`);
    if (row.rarete && !RARITY_NAMES[fold(row.rarete)]) errors.push(`${at} : rareté « ${row.rarete} » inconnue (${Object.values(LABELS).join(", ")})`);
    for (const [column, value] of [["numero", number], ["nom", fold(row.nom)]]) {
      if (!value) continue;
      if (seen[column].has(value)) errors.push(`${at} : ${column === "numero" ? "numéro" : "nom"} en doublon avec la ligne ${seen[column].get(value)} (${column === "numero" ? number : row.nom})`);
      else seen[column].set(value, row.line);
    }
    if (number && !images.has(number)) errors.push(`${at} : image manquante pour le numéro ${number}`);
  }
  for (const [number, file] of images) if (!seen.numero.has(number)) errors.push(`${file} : aucune ligne du tableau avec le numéro ${number}`);
}

/**
 * Une image en WebP 800 × 1120. Jamais étirée ni coupée : un autre format est centré, avec des marges transparentes, et signalé.
 * @returns {Promise<{ data: Buffer, notes: string[] }>}
 */
export async function convertImage(input) {
  const meta = await sharp(input).metadata();
  if (meta.format !== "png" && meta.format !== "jpeg") throw new RefusalError(`mauvais format (${meta.format}), le fichier n'est ni un PNG ni un JPG`);
  // Une photo de téléphone peut être « couchée » avec une consigne de rotation (orientations 5 à 8).
  const [width, height] = meta.orientation >= 5 ? [meta.height, meta.width] : [meta.width, meta.height];
  const scale = Math.min(IMAGE_WIDTH / width, IMAGE_HEIGHT / height);
  const [dx, dy] = [IMAGE_WIDTH - Math.round(width * scale), IMAGE_HEIGHT - Math.round(height * scale)];
  const notes = [];
  if (dx > 2) notes.push(`image ${width}×${height} plus étroite que la carte : bandes transparentes à gauche et à droite (${dx} px au total), rien n'est coupé ni étiré`);
  if (dy > 2) notes.push(`image ${width}×${height} plus large que la carte : bandes transparentes en haut et en bas (${dy} px au total), rien n'est coupé ni étiré`);
  if (scale > 1.01) notes.push(`image ${width}×${height} agrandie : elle risque d'être floue`);
  const resized = await sharp(input).rotate().ensureAlpha()
    .resize(IMAGE_WIDTH, IMAGE_HEIGHT, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png().toBuffer();
  for (let quality = 90; quality >= 40; quality -= 10) {
    const data = await sharp(resized).webp({ quality }).toBuffer();
    if (data.length <= IMAGE_MAX_BYTES) return { data, notes };
  }
  throw new RefusalError(`impossible de descendre sous ${IMAGE_MAX_BYTES / 1024} Ko sans abîmer l'image`);
}

const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);

/** La planche n'est pas un module CSS : `:global(x)` devient `x`, où qu'il soit (sous `@media`, sélecteur sur plusieurs lignes). */
export const unwrapGlobal = (css) => css.replace(/:global\(((?:[^()]|\([^()]*\))*)\)/g, "$1");

/** Planche à valider : les cartes avec la VRAIE feuille de style de l'application (`TcgCard.module.css`), images incluses. */
export function renderBoard({ game, cards, images, warnings }) {
  const css = readFileSync(fileURLToPath(new URL("../src/components/cartes/TcgCard.module.css", import.meta.url)), "utf8");
  const items = cards.map((card) => `<figure>
<span class="frame medium"><span class="card printed${card.rarity === "SUMMIT" ? " holo" : ""}"><img class="image" src="data:image/webp;base64,${images.get(card.code).toString("base64")}" alt="${escapeHtml(card.imageAlt)}"></span></span>
<figcaption><b>${card.number}. ${escapeHtml(card.name)}</b><br>${LABELS[card.rarity]}${card.quote ? `<br><i>« ${escapeHtml(card.quote)} »</i>` : ""}<br><small>${escapeHtml(card.imageAlt)}</small></figcaption>
</figure>`).join("\n");
  const summary = Object.entries(LABELS).map(([rarity, label]) => `${label} : ${cards.filter((card) => card.rarity === rarity).length}`).join(" · ");
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Planche ${escapeHtml(game.title)}</title>
<style>${unwrapGlobal(css)}
body { margin: 0; padding: 24px 16px; background: #0d0a20; color: #f4f1ff; font: 15px/1.45 system-ui, sans-serif; }
h1 { margin: 0 0 4px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 200px)); justify-content: center; gap: 24px 16px; margin-top: 24px; }
figure { margin: 0; }
figcaption { margin-top: 8px; font-size: 13px; }
small { color: #c9c3e0; }
.warnings { color: #ffe7a7; }
</style></head><body>
<h1>${escapeHtml(game.title)} : ${cards.length} ${plural(cards.length, "carte")}</h1>
<p>${summary}</p>
${warnings.length ? `<ul class="warnings">${warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
<p>Les images sont montrées comme dans l'application : coins arrondis compris. Le nom et la citation sous chaque carte doivent être les mêmes que sur l'image.</p>
<div class="grid">
${items}
</div></body></html>
`;
}

/**
 * Dossier → `public/cartes/<jeu>/*.webp`, `data/cartes/<jeu>.json` et planche. `root` : racine du dépôt.
 * @returns {Promise<{ game: object, cards: object[], warnings: string[], board: string, dataFile: string }>}
 */
export async function prepare({ folder, gameName, root }) {
  const game = findGame(gameName);
  if (!game) throw new RefusalError(`jeu « ${gameName} » inconnu. Nom du dossier ou --jeu= parmi : ${GAMES.map((entry) => entry.slug).join(", ")}`);
  if (!existsSync(folder)) throw new RefusalError(`dossier introuvable : ${folder}`);
  const files = readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name).sort();
  const rows = readTable(folder, files);
  if (!rows.length) throw new RefusalError("le tableau ne contient aucune carte");
  const errors = [];
  const images = readImages(files, errors);
  checkRows(rows, images, errors);
  const refuse = () => { if (errors.length) throw new RefusalError(`${errors.length} ${plural(errors.length, "erreur")}, rien n'a été écrit :\n  ! ${errors.join("\n  ! ")}`); };
  refuse();

  const dataFile = `data/cartes/${game.slug}.json`;
  const dataPath = join(root, dataFile);
  const previous = existsSync(dataPath) ? JSON.parse(readFileSync(dataPath, "utf8")) : [];
  const warnings = [];
  const webps = new Map();
  const hashes = new Map();
  const cards = [];
  for (const row of rows.sort((a, b) => Number(a.numero) - Number(b.numero))) {
    const number = Number(row.numero);
    const code = `${game.prefix}-${String(number).padStart(3, "0")}`;
    const file = images.get(number);
    const input = readFileSync(join(folder, file));
    const hash = createHash("sha256").update(input).digest("hex");
    if (hashes.has(hash)) errors.push(`image en doublon : ${hashes.get(hash)} et ${file} sont identiques`);
    hashes.set(hash, file);
    try {
      const { data, notes } = await convertImage(input);
      webps.set(code, data);
      warnings.push(...notes.map((note) => `${file} : ${note}`));
    } catch (error) {
      errors.push(`${file} : ${error instanceof RefusalError ? error.message : "image illisible ou abîmée"}`);
    }
    cards.push({
      code, name: row.nom, rarity: RARITY_NAMES[fold(row.rarete)], set: game.slug, number, quote: row.citation, game: game.title,
      image: `/cartes/${game.slug}/${code}.webp`, imageAlt: row.description,
      // Réglage absent du tableau : une carte déjà exclusive le reste.
      exclusive: previous.find((card) => card.code === code)?.exclusive === true,
    });
  }
  refuse();

  // Le même contrôle que l'import, sur une copie de travail, avant de toucher au dépôt.
  const staging = mkdtempSync(join(tmpdir(), "cartes-"));
  try {
    mkdirSync(join(staging, "cartes", game.slug), { recursive: true });
    for (const [code, data] of webps) writeFileSync(join(staging, "cartes", game.slug, `${code}.webp`), data);
    const result = validateCards(cards, { publicDir: staging });
    if (result.problems.length) throw new RefusalError(`rien n'a été écrit :\n${formatProblems(result.problems).join("\n")}`);
    warnings.push(...result.warnings);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }

  const gone = previous.filter((card) => !webps.has(card.code)).map((card) => card.code);
  if (gone.length) warnings.push(`cartes retirées depuis la dernière préparation (${gone.join(", ")}) : si le jeu a déjà été importé en production, l'import sera refusé tant que ces codes manquent`);

  const imageDir = join(root, "public", "cartes", game.slug);
  mkdirSync(imageDir, { recursive: true });
  mkdirSync(join(root, "data", "cartes"), { recursive: true });
  for (const [code, data] of webps) writeFileSync(join(imageDir, `${code}.webp`), data);
  const unused = readdirSync(imageDir).filter((file) => !webps.has(file.replace(/\.webp$/, "")));
  if (unused.length) warnings.push(`images inutilisées dans public/cartes/${game.slug}/ : ${unused.join(", ")}`);
  writeFileSync(dataPath, `${JSON.stringify(cards, null, 2)}\n`);
  const board = join(folder, `planche-${game.slug}.html`);
  writeFileSync(board, renderBoard({ game, cards, images: webps, warnings }));
  return { game, cards, warnings, board, dataFile };
}
