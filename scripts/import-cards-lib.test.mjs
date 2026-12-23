import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RefusalError } from "./db-migrate-lib.mjs";
import { fakeCards, webp, writeImage } from "./import-cards-fixtures.mjs";
import {
  DEFAULT_FILE, EXPECTED_DISTRIBUTION, IMAGE_MAX_BYTES, assertImportTarget, buildPlan, formatPlan, formatProblems, parseCards, readArgs, readWebp, toRow, validateCards,
} from "./import-cards-lib.mjs";

const url = (host, database = "base_locale") => `${"postgresql:"}//role:motdepasse@${host}:5432/${database}`;

describe("import-cards : arguments et cible", () => {
  it("dry-run par défaut, sur le modèle Minecraft", () => {
    expect(readArgs([])).toEqual({ file: DEFAULT_FILE, execute: false, confirm: undefined });
    expect(readArgs(["--execute", "--confirm-database=x", "--file=a.json"])).toEqual({ file: "a.json", execute: true, confirm: "x" });
  });

  it.each(["--execute=false", "--execute=", "--activate", "--confirm-database", "--file=", "--File=a", "a.json"])("refuse l'argument %s", (arg) => {
    expect(() => readArgs([arg])).toThrow(RefusalError);
  });

  it.each(["db.example.invalid", "127.0.0.1.example.invalid", "127.0.0.2", "10.0.0.1", "[::1]", "0.0.0.0"])("refuse l'hôte %s, même en dry-run, sans afficher l'URL", (host) => {
    let message = "";
    try { assertImportTarget(url(host), { execute: false }); } catch (error) { message = error.message; }
    expect(message).toMatch(/Hôte refusé/);
    expect(message).not.toMatch(/motdepasse|role|postgresql/);
  });

  it("refuse un paramètre d'URL qui redirigerait la connexion", () => {
    expect(() => assertImportTarget(`${url("127.0.0.1")}?host=db.example.invalid`, { execute: false })).toThrow(/non autorisé/);
  });

  it("exige le nom exact de la base pour écrire", () => {
    for (const confirm of [undefined, "", "autre", "BASE_LOCALE"]) {
      expect(() => assertImportTarget(url("localhost"), { execute: true, confirm })).toThrow(/--confirm-database/);
    }
    expect(assertImportTarget(url("localhost"), { execute: true, confirm: "base_locale" }).database).toBe("base_locale");
    expect(assertImportTarget(url("127.0.0.1"), { execute: false }).database).toBe("base_locale");
  });
});

describe("import-cards : en-tête WebP", () => {
  it.each(["VP8", "VP8L", "VP8X"])("lit les dimensions d'un %s", (format) => {
    expect(readWebp(webp(format, 800, 1120))).toEqual({ format, width: 800, height: 1120 });
    expect(readWebp(webp(format, 1501, 2047))).toEqual({ format, width: 1501, height: 2047 });
  });

  it("refuse un autre format, un fichier vide, tronqué ou corrompu", () => {
    const corrupt = webp("VP8");
    corrupt[23] = 0;
    const lossless = webp("VP8L");
    lossless[20] = 0;
    const unknown = webp("VP8");
    unknown.write("ABCD", 12, "latin1");
    for (const buffer of [Buffer.alloc(0), Buffer.from("\x89PNG\r\n\x1a\n".padEnd(64), "latin1"), webp().subarray(0, 40), webp("VP8", 0, 0), corrupt, lossless, unknown]) {
      expect(readWebp(buffer)).toBeNull();
    }
  });
});

describe("import-cards : validation", () => {
  let publicDir;
  let cards;
  beforeEach(() => {
    publicDir = mkdtempSync(join(tmpdir(), "gn-cartes-"));
    cards = fakeCards();
    for (const card of cards) writeImage(publicDir, card.image);
  });
  afterEach(() => rmSync(publicDir, { recursive: true, force: true }));

  const validate = () => validateCards(cards, { publicDir });
  /** Erreurs attendues sur la seule première carte. */
  const firstErrors = () => {
    const { problems } = validate();
    expect(problems).toHaveLength(1);
    return problems[0].errors.join("\n");
  };

  it("accepte 30 cartes complètes, sans avertissement", () => {
    expect(validate()).toEqual({ problems: [], warnings: [] });
  });

  it("citation et exclusivité facultatives", () => {
    delete cards[0].quote;
    delete cards[0].exclusive;
    cards[1].quote = "";
    expect(validate().problems).toEqual([]);
  });

  it.each([
    ["nom vide", { name: "" }, /nom à remplir/],
    ["nom en espaces", { name: "   " }, /nom à remplir/],
    ["nom absent", { name: undefined }, /nom manquant/],
    ["nom trop long", { name: "a".repeat(121) }, /nom trop long : 121 caractères, maximum 120/],
    ["espace final", { name: "Carte " }, /espace en trop/],
    ["retour à la ligne", { quote: "a\nb" }, /caractère de contrôle/],
    ["citation non textuelle", { quote: 3 }, /citation : texte attendu/],
    ["texte alternatif vide", { imageAlt: "" }, /texte alternatif à remplir/],
    ["jeu vide", { game: "" }, /nom du jeu à remplir/],
    ["rareté inconnue", { rarity: "Rare" }, /rareté inconnue/],
    ["numéro texte", { number: "1" }, /numéro invalide/],
    ["numéro décimal", { number: 1.5 }, /numéro invalide/],
    ["exclusivité texte", { exclusive: "false" }, /true ou false attendu/],
    ["set différent", { set: "autre" }, undefined],
    ["faute de frappe", { nmae: "x" }, /champ inconnu « nmae »/],
    ["champ active", { active: true }, /« active » interdit/],
    ["image vide", { image: "" }, /chemin d'image manquant/],
    ["image hors /cartes/", { image: "/icon-192.webp" }, /chemin d'image refusé/],
    ["remontée de dossier", { image: "/cartes/../cartes/zz-001.webp" }, /chemin d'image refusé/],
    ["antislash", { image: "/cartes/fictif\\zz-001.webp" }, /chemin d'image refusé/],
    ["image absente", { image: "/cartes/fictif/absente.webp" }, /fichier image absent \(public\/cartes\/fictif\/absente\.webp\)/],
    ["dossier absent", { image: "/cartes/nulle-part/zz-001.webp" }, /fichier image absent/],
  ])("refuse : %s", (_name, change, pattern) => {
    Object.assign(cards[0], change);
    if (pattern) expect(firstErrors()).toMatch(pattern);
    else expect(validate().problems).toHaveLength(29); // la première carte donne le set, les 29 autres diffèrent
  });

  it("compte les caractères comme PostgreSQL (un emoji = un caractère)", () => {
    cards[0].name = "🎲".repeat(120);
    expect(validate().problems).toEqual([]);
  });

  it.each(["MC-001", "mc001", "mc-1", "mc_001", "", 1, `${"a".repeat(80)}-001`])("refuse le code %s", (code) => {
    cards[0].code = code;
    expect(firstErrors()).toMatch(/code invalide/);
    expect(validate().problems[0].label).toBe("carte n° 1 du fichier");
  });

  it("refuse les codes et les numéros en double", () => {
    cards[1].code = cards[0].code;
    cards[2].number = cards[0].number;
    const text = formatProblems(validate().problems).join("\n");
    expect(text).toMatch(/code zz-001 déjà utilisé par carte n° 1/);
    expect(text).toMatch(/numéro 1 déjà utilisé par carte n° 1/);
  });

  it("refuse un faux WebP, un mauvais format, un poids excessif et un lien sortant", () => {
    writeImage(publicDir, cards[0].image, Buffer.from("faux".repeat(20)));
    expect(firstErrors()).toMatch(/pas un WebP valide/);
    writeImage(publicDir, cards[0].image, webp("VP8", 800, 1000));
    expect(firstErrors()).toMatch(/800×1000 : format 5:7 obligatoire/);
    writeImage(publicDir, cards[0].image, webp("VP8", 800, 1120, IMAGE_MAX_BYTES + 2));
    expect(firstErrors()).toMatch(/trop lourde \(251 Ko, maximum 250 Ko\)/);
    writeImage(publicDir, cards[0].image, webp("VP8", 800, 1120, IMAGE_MAX_BYTES));
    expect(validate().problems).toEqual([]);

    writeFileSync(join(publicDir, "dehors.webp"), webp());
    symlinkSync(join(publicDir, "dehors.webp"), join(publicDir, "cartes/fictif/lien.webp"));
    cards[0].image = "/cartes/fictif/lien.webp";
    expect(firstErrors()).toMatch(/sort de public\/cartes/);
  });

  it("avertit seulement : autre taille 5:7, répartition, numéro ou image incohérents", () => {
    writeImage(publicDir, cards[0].image, webp("VP8", 500, 700));
    cards[1].rarity = "SUMMIT";
    cards[2].number = 99;
    cards[3].image = cards[4].image;
    const { problems, warnings } = validate();
    expect(problems).toEqual([]);
    expect(warnings).toHaveLength(4);
    expect(warnings.join("\n")).toMatch(/répartition 13\/8\/4\/3\/1\/1 différente de 14\/8\/4\/3\/1\/0/);
  });

  it("refuse un JSON illisible, vide ou non tabulaire, une entrée qui n'est pas un objet ; tolère la marque de Windows", () => {
    for (const text of ["{", "[]", "{}", "null"]) expect(() => parseCards(text)).toThrow(RefusalError);
    expect(parseCards("\uFEFF[{}]")).toEqual([{}]);
    cards[0] = null;
    expect(validate().problems.some(({ errors }) => errors.includes("objet JSON attendu"))).toBe(true);
  });
});

describe("import-cards : modèle livré (data/cartes/minecraft.json)", () => {
  const cards = parseCards(readFileSync(DEFAULT_FILE, "utf8"));

  it("30 codes mc-001 à mc-030, chacun avec son numéro et son image, dans le set minecraft", () => {
    expect(cards.map(({ code, number, set, game, image }) => ({ code, number, set, game, image }))).toEqual(
      Array.from({ length: 30 }, (_, index) => {
        const code = `mc-${String(index + 1).padStart(3, "0")}`;
        return { code, number: index + 1, set: "minecraft", game: "Minecraft", image: `/cartes/minecraft/${code}.webp` };
      }),
    );
  });

  // Vrai pour le modèle vide comme pour le fichier rempli : aucune faute de champ, de code ou de rareté.
  it("répartition du cahier et champs connus", () => {
    const { problems, warnings } = validateCards(cards, { publicDir: "public" });
    expect(warnings.filter((warning) => warning.startsWith("répartition"))).toEqual([]);
    expect(problems.flatMap(({ errors }) => errors).filter((error) => /inconnu|interdit|invalide|déjà utilisé/.test(error))).toEqual([]);
    expect(Object.values(EXPECTED_DISTRIBUTION).reduce((sum, count) => sum + count, 0)).toBe(30);
  });

  it("un modèle vide est refusé, avec ce qui manque sur chaque carte", () => {
    const blank = cards.map((card) => ({ ...card, name: "", quote: "", imageAlt: "" }));
    const emptyDir = mkdtempSync(join(tmpdir(), "gn-cartes-vide-"));
    try {
      const { problems } = validateCards(blank, { publicDir: emptyDir });
      expect(problems.map(({ label }) => label)).toEqual(cards.map(({ code }) => code));
      for (const { label, errors } of problems) {
        expect(errors).toEqual(["nom à remplir (« name »)", "texte alternatif à remplir (« imageAlt »)", `fichier image absent (public/cartes/minecraft/${label}.webp)`]);
      }
      expect(formatProblems(problems)[0]).toBe("Erreurs : 90 sur 30 cartes");
    } finally { rmSync(emptyDir, { recursive: true, force: true }); }
  });
});

describe("import-cards : plan", () => {
  const [first, second] = fakeCards();
  const stored = (card, change = {}) => ({ id: `id-${card.code}`, active: true, ...toRow(card), ...change });

  it("création inactive ; citation vide et exclusivité fausse non écrites", () => {
    const plan = buildPlan([{ ...first, quote: "" }, { ...second, exclusive: true }], [], new Set());
    expect(plan.create.map(({ active }) => active)).toEqual([false, false]);
    expect(plan.create[0].metadata).toEqual({ number: 1, game: first.game, image: first.image, imageAlt: first.imageAlt });
    expect(plan.create[1].metadata.exclusive).toBe(true);
  });

  it("carte identique = inchangée, même avec d'autres clés et un autre ordre", () => {
    const metadata = { extra: { a: 1 }, ...Object.fromEntries(Object.entries(toRow(first).metadata).reverse()) };
    expect(buildPlan([first], [stored(first, { metadata })], new Set())).toMatchObject({ create: [], update: [], unchanged: [first.code], problems: [] });
  });

  it("mise à jour : jamais `active`, clés étrangères gardées, citation retirée", () => {
    const current = stored(first, { name: "Ancien", metadata: { ...toRow(first).metadata, extra: 1 } });
    const [update] = buildPlan([{ ...first, quote: "" }], [current], new Set()).update;
    expect(update.changed).toEqual(["name", "quote"]);
    expect(update.data).not.toHaveProperty("active");
    expect(update.data.metadata).toMatchObject({ extra: 1 });
    expect(update.data.metadata).not.toHaveProperty("quote");
  });

  it("carte possédée : rareté et exclusivité figées, dans les deux sens ; libres sinon", () => {
    const current = stored(first);
    const exclusive = stored({ ...first, exclusive: true });
    const owned = new Set([current.id]);
    expect(buildPlan([{ ...first, rarity: "RARE" }], [current], owned).problems[0].errors[0]).toMatch(/rareté COMMON → RARE refusée/);
    expect(buildPlan([{ ...first, exclusive: true }], [current], owned).problems[0].errors[0]).toMatch(/exclusivité refusé/);
    expect(buildPlan([first], [exclusive], owned).problems[0].errors[0]).toMatch(/exclusivité refusé/);
    expect(buildPlan([{ ...first, name: "Nouveau" }], [current], owned).update).toHaveLength(1);
    expect(buildPlan([{ ...first, rarity: "RARE", exclusive: true }], [current], new Set()).update[0].changed).toEqual(["rarity", "exclusive"]);
  });

  it("refuse une metadata en base qui n'est pas un objet", () => {
    for (const metadata of [null, [], "x"]) expect(buildPlan([first], [stored(first, { metadata })], new Set()).problems).toHaveLength(1);
  });

  it("signale les cartes du set absentes du fichier, et accorde le rapport", () => {
    const other = stored(second, { code: "yy-001", setCode: "autre" });
    const plan = buildPlan([first], [stored(second), other], new Set());
    expect(plan.absent).toEqual([second.code]);
    const text = formatPlan(plan, { execute: false }).join("\n");
    expect(text).toContain("À créer : 1 (inactive)");
    expect(text).toContain("absente du fichier (conservée, rien n'est supprimé) : zz-002");
    expect(formatPlan(plan, { execute: true })[0]).toBe("Créées : 1 (inactive)");
  });
});
