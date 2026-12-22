import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertLocalTestDatabase } from "../src/lib/test-local-database";
import { fakeCards, writeImage } from "./import-cards-fixtures.mjs";

// Le vrai script, lancé dans un dossier temporaire (./public et cartes fictifs), sur le PostgreSQL de test.
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCRIPT = resolve("scripts/import-cards.mjs");

if (!TEST_DATABASE_URL) console.warn("[import-cards] TEST_DATABASE_URL absente : intégrations SKIPPÉES.");

describe.skipIf(!TEST_DATABASE_URL)("import-cards : script réel (Postgres local)", () => {
  let db;
  let work;
  let cards;
  let database;

  beforeAll(() => {
    assertLocalTestDatabase(TEST_DATABASE_URL);
    database = new URL(TEST_DATABASE_URL).pathname.slice(1);
    db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
    work = mkdtempSync(join(tmpdir(), "gn-import-cartes-"));
    mkdirSync(join(work, "data"));
    for (const card of fakeCards()) writeImage(join(work, "public"), card.image);
  });
  afterAll(async () => {
    await db?.$disconnect();
    if (work) rmSync(work, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Card", "Membership", "Community", "User" CASCADE');
    cards = fakeCards();
  }, 30_000);

  const run = (extra = [], url = TEST_DATABASE_URL) => {
    writeFileSync(join(work, "data/cartes.json"), JSON.stringify(cards));
    const env = { ...process.env, CARDS_DATABASE_URL: url };
    delete env.DATABASE_URL;
    const result = spawnSync(process.execPath, [SCRIPT, "--file=data/cartes.json", ...extra], { cwd: work, env, encoding: "utf8" });
    return { status: result.status, output: result.stdout + result.stderr };
  };
  const write = () => run(["--execute", `--confirm-database=${database}`]);
  const snapshot = () => db.card.findMany({ orderBy: { code: "asc" } });
  const give = async (code, quantity) => {
    const community = await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } });
    const user = await db.user.create({ data: { discordId: "import-1", discordName: "Joueur fictif" } });
    const card = await db.card.findUniqueOrThrow({ where: { code } });
    await db.cardInventory.create({ data: { communityId: community.id, userId: user.id, cardId: card.id, quantity } });
  };

  it("dry-run par défaut et refus de confirmation : aucune écriture", async () => {
    const dry = run();
    expect(dry.status, dry.output).toBe(0);
    expect(dry.output).toContain("À créer : 30 (inactives)");
    expect(dry.output).toContain("DRY-RUN : aucune écriture");
    expect(run(["--execute"]).status).toBe(2);
    expect(run(["--execute", "--confirm-database=autre"]).status).toBe(2);
    expect(await db.card.count()).toBe(0);
  }, 60_000);

  it("création inactive, puis seconde exécution sans aucune écriture", async () => {
    const first = write();
    expect(first.status, first.output).toBe(0);
    expect(first.output).toContain("Créées : 30 (inactives)");
    const before = await snapshot();
    expect(before).toHaveLength(30);
    expect(before.every((card) => card.active === false)).toBe(true);
    expect(before[0]).toMatchObject({
      code: "zz-001", name: "Carte fictive 1", rarity: "COMMON", setCode: "fictif",
      metadata: { number: 1, quote: "Citation fictive 1", game: "Jeu fictif", image: "/cartes/fictif/zz-001.webp", imageAlt: "Description fictive 1" },
    });
    expect(before[0].metadata).not.toHaveProperty("exclusive");

    // `xmin` change à la moindre écriture d'une ligne, même à valeurs identiques.
    const versions = () => db.$queryRaw`SELECT "code", xmin::text AS version FROM "Card" ORDER BY "code"`;
    const versionsBefore = await versions();
    const second = write();
    expect(second.status, second.output).toBe(0);
    expect(second.output).toContain("Inchangées : 30");
    expect(second.output).toContain("rien à écrire");
    expect(await versions()).toEqual(versionsBefore);
    expect(await snapshot()).toEqual(before);
  }, 60_000);

  it("mise à jour : `active` et les clés étrangères de metadata sont conservés, rien n'est supprimé", async () => {
    write();
    const target = await db.card.findUniqueOrThrow({ where: { code: "zz-001" } });
    await db.card.update({ where: { id: target.id }, data: { active: true, metadata: { ...target.metadata, artiste: "fictif" } } });
    cards[0].name = "Nom corrigé";
    cards[0].quote = "";
    cards[1].name = "Autre nom";
    cards.pop();
    const result = write();
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain("Mises à jour : 2");
    expect(result.output).toContain("rien n'est supprimé) : zz-030");
    const after = await snapshot();
    expect(after).toHaveLength(30);
    expect(after[0]).toMatchObject({ id: target.id, name: "Nom corrigé", active: true, metadata: { artiste: "fictif", number: 1 } });
    expect(after[0].metadata).not.toHaveProperty("quote");
    expect(after[1]).toMatchObject({ name: "Autre nom", active: false });
  }, 60_000);

  it("rareté ou exclusivité changée sur une carte possédée : refus, y compris des autres changements", async () => {
    write();
    await give("zz-001", 1);
    const before = await snapshot();
    cards[1].name = "Changement valable";
    for (const change of [{ rarity: "RARE" }, { exclusive: true }]) {
      cards[0] = { ...fakeCards()[0], ...change };
      const result = write();
      expect(result.status, result.output).toBe(2);
      expect(result.output).toMatch(/! zz-001 : .*refusé/);
      expect(result.output).toContain("À mettre à jour : 1");
    }
    expect(await snapshot()).toEqual(before);
  }, 60_000);

  it("ligne d'inventaire à zéro : aucun exemplaire possédé, la rareté reste modifiable", async () => {
    write();
    await give("zz-001", 0);
    cards[0].rarity = "RARE";
    const result = write();
    expect(result.status, result.output).toBe(0);
    expect((await snapshot())[0].rarity).toBe("RARE");
  }, 60_000);

  it("une seule carte invalide : aucune des 30 n'est écrite", async () => {
    cards[29].name = "";
    const result = write();
    expect(result.status).toBe(2);
    expect(result.output).toContain("! zz-030 : nom à remplir");
    expect(await db.card.count()).toBe(0);
  }, 60_000);

  it("erreur de la base au milieu des écritures : tout est annulé", async () => {
    await db.$executeRawUnsafe(`CREATE FUNCTION import_cards_test_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'panne simulée'; END $$`);
    try {
      await db.$executeRawUnsafe(`CREATE TRIGGER import_cards_test_fail BEFORE INSERT ON "Card" FOR EACH ROW WHEN (NEW."code" = 'zz-015') EXECUTE FUNCTION import_cards_test_fail()`);
      const result = write();
      expect(result.status, result.output).toBe(1);
      expect(result.output).toContain("panne simulée");
      expect(await db.card.count()).toBe(0);
    } finally {
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS import_cards_test_fail() CASCADE`);
    }
    expect(write().status).toBe(0);
  }, 60_000);

  it("hôte distant ou variable absente : refus, sans URL ni mot de passe affichés", () => {
    const remote = run([], `${"postgresql:"}//role:secret-fictif@db.example.invalid/appdb`);
    expect(remote.status).toBe(2);
    expect(remote.output).toContain("Hôte refusé");
    expect(remote.output).not.toMatch(/secret-fictif|postgresql:|example/);
    const unreachable = run([], `${"postgresql:"}//role:secret-fictif@127.0.0.1:1/appdb`);
    expect(unreachable.status).toBe(1);
    expect(unreachable.output).not.toMatch(/secret-fictif|postgresql:/);
    const missing = run([], "");
    expect(missing.status).toBe(2);
    expect(missing.output).toContain("CARDS_DATABASE_URL est absente");
  }, 60_000);
});
