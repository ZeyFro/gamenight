import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findGame } from "./cards-games.mjs";
import { RefusalError } from "./db-migrate-lib.mjs";
import { IMAGE_MAX_BYTES, readWebp, validateCards } from "./import-cards-lib.mjs";
import { fakeGame } from "./preparer-cartes-fixtures.mjs";
import { convertImage, decodeTable, parseCsv, prepare, unwrapGlobal } from "./preparer-cartes-lib.mjs";

const temp = mkdtempSync(join(tmpdir(), "preparer-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));
let counter = 0;
const workspace = () => {
  const dir = join(temp, String(++counter));
  mkdirSync(join(dir, "depot"), { recursive: true });
  return { folder: join(dir, "gta-5"), root: join(dir, "depot") };
};
const solid = (width, height, color = "#c33") => sharp({ create: { width, height, channels: 3, background: color } }).png().toBuffer();

describe("feuille de style de la planche", () => {
  it("ne garde aucun :global, même sous @media ou sur plusieurs lignes", () => {
    const css = [
      ":global(html[data-ambient-motion=\"off\"]) .holo::before { animation: none; }",
      "@media (prefers-reduced-motion: reduce) { :global(html[data-gn-card-fx]) .card::after { animation: none; } }",
      ":global(html[data-a]) .show .glint,\n  :global(:is(.b, .c)) .d { opacity: 0; }",
    ].join("\n");
    expect(unwrapGlobal(css)).toBe([
      "html[data-ambient-motion=\"off\"] .holo::before { animation: none; }",
      "@media (prefers-reduced-motion: reduce) { html[data-gn-card-fx] .card::after { animation: none; } }",
      "html[data-a] .show .glint,\n  :is(.b, .c) .d { opacity: 0; }",
    ].join("\n"));
  });
});

describe("tableau", () => {
  it("point-virgule, virgule, guillemets, lignes vides et encodage Windows", () => {
    expect(parseCsv('a;b\r\n1;"x ; ""y"""\r\n')).toEqual([["a", "b"], ["1", 'x ; "y"']]);
    expect(parseCsv("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(decodeTable(Buffer.from("Épique", "latin1"))).toBe("Épique");
    expect(decodeTable(Buffer.from("Épique", "utf8"))).toBe("Épique");
  });
});

describe("images", () => {
  const alpha = async (data, left, top) => (await sharp(data).ensureAlpha().extract({ left, top, width: 1, height: 1 }).raw().toBuffer())[3];

  it("bon format : 800 × 1120, sans rien signaler", async () => {
    const { data, notes } = await convertImage(await solid(1000, 1400));
    expect(readWebp(data)).toMatchObject({ width: 800, height: 1120 });
    expect(notes).toEqual([]);
  });

  it("autre format : marges transparentes et avertissement, jamais étirée ni coupée", async () => {
    const { data, notes } = await convertImage(await solid(1024, 1536));
    expect(readWebp(data)).toMatchObject({ width: 800, height: 1120 });
    expect(notes.join()).toContain("à gauche et à droite (53 px");
    expect(await alpha(data, 5, 500)).toBe(0);
    expect(await alpha(data, 400, 2)).toBe(255);
    expect((await convertImage(await solid(400, 400))).notes.join()).toMatch(/en haut et en bas.*\n?.*agrandie/);
  });

  it("image détaillée : la qualité baisse jusqu'à tenir en 250 Ko ; impossible, elle est refusée", async () => {
    const noise = (amplitude) => sharp(Buffer.from(Array.from({ length: 800 * 1120 * 3 }, (_, i) => 128 + (((i * 2654435761) % 251) % amplitude))),
      { raw: { width: 800, height: 1120, channels: 3 } }).png().toBuffer();
    const detailed = await noise(60);
    expect((await sharp(detailed).webp({ quality: 90 }).toBuffer()).length).toBeGreaterThan(IMAGE_MAX_BYTES);
    expect((await convertImage(detailed)).data.length).toBeLessThanOrEqual(IMAGE_MAX_BYTES);
    await expect(convertImage(await noise(251))).rejects.toThrow("250 Ko");
  }, 60_000);

  it("refuse autre chose qu'un PNG ou un JPG, même bien nommé", async () => {
    await expect(convertImage(await sharp(await solid(50, 70)).webp().toBuffer())).rejects.toThrow(RefusalError);
  });
});

describe("préparation d'un jeu complet", () => {
  let space;
  let result;
  beforeAll(async () => {
    space = workspace();
    await fakeGame(space.folder);
    result = await prepare({ ...space, gameName: "gta-5" });
  }, 60_000);

  it("30 images, le fichier du jeu et la planche, valides pour l'import", () => {
    expect(result.warnings).toEqual([]);
    expect(result.cards).toHaveLength(30);
    expect(result.cards[0]).toMatchObject({ code: "gta5-001", set: "gta-5", game: "GTA 5", rarity: "COMMON", image: "/cartes/gta-5/gta5-001.webp" });
    expect(readdirSync(join(space.root, "public/cartes/gta-5"))).toHaveLength(30);
    const written = JSON.parse(readFileSync(join(space.root, "data/cartes/gta-5.json"), "utf8"));
    expect(validateCards(written, { publicDir: join(space.root, "public") })).toEqual({ problems: [], warnings: [] });
    const board = readFileSync(result.board, "utf8");
    expect(board.match(/<figure>/g)).toHaveLength(30);
    expect(board).not.toContain(":global");
  });

  it("relancé : mêmes fichiers ; une carte déjà exclusive le reste", async () => {
    const file = join(space.root, "data/cartes/gta-5.json");
    const cards = JSON.parse(readFileSync(file, "utf8"));
    cards[0].exclusive = true;
    writeFileSync(file, JSON.stringify(cards));
    await prepare({ ...space, gameName: "GTA 5" });
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(cards);
  }, 60_000);
});

describe("refus : un message clair et rien d'écrit", () => {
  const cases = [
    ["image manquante", (folder) => rmSync(join(folder, "07.png")), /image manquante pour le numéro 7/],
    ["deux images pour un numéro", (folder) => writeFileSync(join(folder, "7 bis.png"), readFileSync(join(folder, "07.png"))), /image en doublon pour le numéro 7/],
    ["deux fois la même image", (folder) => writeFileSync(join(folder, "08.png"), readFileSync(join(folder, "07.png"))), /identiques/],
    ["format d'image", (folder) => writeFileSync(join(folder, "31.webp"), "x"), /31\.webp : mauvais format/],
    ["fichier abîmé", (folder) => writeFileSync(join(folder, "07.png"), "pas une image"), /07\.png : image illisible/],
    ["image sans ligne", async (folder) => writeFileSync(join(folder, "31.png"), await solid(800, 1120)), /31\.png : aucune ligne/],
  ];
  const tableCases = [
    ["rareté inconnue", [";Rare;", ";Super rare;"], /rareté « Super rare » inconnue/],
    ["numéro en double", ["\n2;", "\n1;"], /numéro en doublon/],
    ["nom en double", ["Carte 2;", "Carte 1;"], /nom en doublon/],
    ["description vide", ["Dessin 3\n", "\n"], /ligne 4 : description à remplir/],
    ["colonne absente", ["description", "texte"], /colonne absente \(description\)/],
  ];

  it.each([...cases, ...tableCases.map(([name, [from, to], expected]) => [name, (folder) => {
    const file = join(folder, "cartes.csv");
    writeFileSync(file, readFileSync(file, "utf8").replace(from, to));
  }, expected])])("%s", async (_name, spoil, expected) => {
    const space = workspace();
    await fakeGame(space.folder);
    await spoil(space.folder);
    await expect(prepare({ ...space, gameName: "gta-5" })).rejects.toThrow(expected);
    expect(existsSync(join(space.root, "data"))).toBe(false);
    expect(existsSync(join(space.root, "public"))).toBe(false);
  }, 60_000);

  it("jeu inconnu, et la commande sort en code 2", async () => {
    const space = workspace();
    await expect(prepare({ ...space, gameName: "mincraft" })).rejects.toThrow(/inconnu/);
    const run = spawnSync(process.execPath, ["scripts/preparer-cartes.mjs", space.folder], { encoding: "utf8" });
    expect(run.status).toBe(2);
    expect(run.stderr).toContain("REFUSÉ : dossier introuvable");
  });
});

describe("écarts signalés sans refus, et cartes Sommet", () => {
  it("répartition différente : avertissement", async () => {
    const space = workspace();
    await fakeGame(space.folder, { Commune: 2, Rare: 1 });
    const { warnings } = await prepare({ ...space, gameName: "gta-5" });
    expect(warnings).toEqual(["répartition 2/1/0/0/0 différente de 14/8/4/3/1 (COMMON/RARE/EPIC/LEGENDARY/MYTHIC)"]);
  }, 30_000);

  it("des Sommet en plus des 30, ou un dossier « sommet » à elles seules : aucun avertissement", async () => {
    const space = workspace();
    await fakeGame(space.folder, { Commune: 14, Rare: 8, "Épique": 4, "Légendaire": 3, Mythique: 1, Sommet: 1 });
    expect((await prepare({ ...space, gameName: "gta-5" })).warnings).toEqual([]);
    const alone = workspace();
    await fakeGame(alone.folder, { Sommet: 2 });
    const { cards, warnings } = await prepare({ ...alone, gameName: "Sommet" });
    expect(warnings).toEqual([]);
    expect(cards.map((card) => card.code)).toEqual(["sommet-001", "sommet-002"]);
    expect(findGame("Garry's Mod").slug).toBe("garrys-mod");
  }, 60_000);
});
