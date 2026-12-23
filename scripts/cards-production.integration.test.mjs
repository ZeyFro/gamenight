import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertLocalTestDatabase } from "../src/lib/test-local-database";
import { targetLabel } from "./cards-production-lib.mjs";
import { parseTarget } from "./db-migrate-lib.mjs";

// Le vrai script, avec le vrai fichier Minecraft et ses vraies images, sur le PostgreSQL de test.
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
if (!TEST_DATABASE_URL) console.warn("[cards-production] TEST_DATABASE_URL absente : intégrations SKIPPÉES.");

describe.skipIf(!TEST_DATABASE_URL)("cards-production : script réel (Postgres local)", () => {
  let db;
  let label;

  beforeAll(() => {
    assertLocalTestDatabase(TEST_DATABASE_URL);
    label = targetLabel(parseTarget(TEST_DATABASE_URL));
    db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Card", "Membership", "Community", "User" CASCADE');
    // Deux cartes d'un autre jeu, une active et une inactive : aucune action ne doit les toucher.
    await db.card.createMany({ data: [{ code: "zz-001", name: "Autre", rarity: "COMMON", setCode: "autre", active: true }, { code: "zz-002", name: "Autre 2", rarity: "RARE", setCode: "autre", active: false }] });
  }, 30_000);

  const run = (env = {}) => {
    const result = spawnSync(process.execPath, ["scripts/cards-production.mjs"], {
      env: { PATH: process.env.PATH, CARDS_PRODUCTION_DATABASE_URL: TEST_DATABASE_URL, ...env }, encoding: "utf8",
    });
    return { status: result.status, output: result.stdout + result.stderr };
  };
  const act = (action, phrase) => run({ CARDS_ACTION: action, CARDS_CONFIRM_DATABASE: label, CARDS_CONFIRM_ACTION: phrase });
  const load = () => act("importer", "IMPORTER MINECRAFT");
  const activate = () => act("activer", "ACTIVER MINECRAFT");
  const deactivate = () => act("desactiver", "DESACTIVER MINECRAFT");
  // `xmin` change à la moindre écriture d'une ligne, même à valeurs identiques.
  const versions = (set) => db.$queryRaw`SELECT "code", "active", xmin::text AS version FROM "Card" WHERE "setCode" = ${set} ORDER BY "code"`;
  const active = () => db.card.count({ where: { setCode: "minecraft", active: true } });
  const withFailure = async (sql, work) => {
    await db.$executeRawUnsafe(`CREATE FUNCTION cards_production_test() RETURNS trigger LANGUAGE plpgsql AS $$ ${sql} $$`);
    try {
      await db.$executeRawUnsafe(`CREATE TRIGGER cards_production_test BEFORE INSERT OR UPDATE ON "Card" FOR EACH ROW WHEN (NEW."code" = 'mc-015') EXECUTE FUNCTION cards_production_test()`);
      await work();
    } finally {
      await db.$executeRawUnsafe("DROP FUNCTION IF EXISTS cards_production_test() CASCADE");
    }
  };

  it("essai par défaut, puis chaque confirmation absente ou fausse : aucune écriture", async () => {
    const dry = run();
    expect(dry.status, dry.output).toBe(0);
    expect(dry.output).toContain(`Identifiant de la base : ${label}`);
    expect(dry.output).toContain("À créer : 30");
    expect(dry.output).toContain("ESSAI : aucune écriture");
    for (const env of [
      { CARDS_ACTION: "importer" },
      { CARDS_ACTION: "importer", CARDS_CONFIRM_DATABASE: label },
      { CARDS_ACTION: "importer", CARDS_CONFIRM_DATABASE: label.split("-")[0], CARDS_CONFIRM_ACTION: "IMPORTER MINECRAFT" },
      { CARDS_ACTION: "activer", CARDS_CONFIRM_DATABASE: label, CARDS_CONFIRM_ACTION: "IMPORTER MINECRAFT" },
      { CARDS_ACTION: "supprimer", CARDS_CONFIRM_DATABASE: label },
    ]) expect(run(env).status).toBe(2);
    expect(await db.card.count({ where: { setCode: "minecraft" } })).toBe(0);
  }, 60_000);

  it("import : 30 cartes inactives, bien réparties ; relance sans aucune écriture", async () => {
    const first = load();
    expect(first.status, first.output).toBe(0);
    expect(first.output).toContain("Cartes Minecraft en base : 30 sur 30, dont 0 actives");
    const groups = await db.card.groupBy({ by: ["rarity"], where: { setCode: "minecraft", active: false }, _count: { _all: true } });
    expect(Object.fromEntries(groups.map((row) => [row.rarity, row._count._all]))).toEqual({ COMMON: 14, RARE: 8, EPIC: 4, LEGENDARY: 3, MYTHIC: 1 });
    const before = await versions("minecraft");
    const second = load();
    expect(second.output).toContain("Inchangées : 30");
    expect(await versions("minecraft")).toEqual(before);
  }, 60_000);

  it("erreur au milieu, ou carte altérée en chemin : tout est annulé, et la relance réussit", async () => {
    await withFailure("BEGIN RAISE EXCEPTION 'panne simulée'; END", async () => {
      const result = load();
      expect(result.status, result.output).toBe(1);
      expect(await db.card.count({ where: { setCode: "minecraft" } })).toBe(0);
    });
    await withFailure("BEGIN NEW.\"name\" := 'altérée'; RETURN NEW; END", async () => {
      const result = load();
      expect(result.status, result.output).toBe(2);
      expect(result.output).toContain("29 identiques");
      expect(await db.card.count({ where: { setCode: "minecraft" } })).toBe(0);
    });
    expect(load().status).toBe(0);
  }, 60_000);

  it("activation puis désactivation : Minecraft seulement, relançables, tout ou rien", async () => {
    const others = await versions("autre");
    expect(activate().status).toBe(2);
    load();
    await withFailure("BEGIN RAISE EXCEPTION 'panne simulée'; END", async () => {
      expect(activate().status).toBe(1);
      expect(await active()).toBe(0);
    });
    const on = activate();
    expect(on.status, on.output).toBe(0);
    expect(on.output).toContain("OK : 30 cartes activées");
    expect(on.output).toContain("Cartes actives des autres jeux, jamais modifiées ici : 1");
    const before = await versions("minecraft");
    expect(activate().output).toContain("rien à changer");
    // Relancer l'import après l'activation ne désactive rien.
    expect(load().status).toBe(0);
    expect(await versions("minecraft")).toEqual(before);
    expect(deactivate().output).toContain("OK : 30 cartes désactivées");
    expect(await active()).toBe(0);
    expect(deactivate().output).toContain("rien à changer");
    expect(await versions("autre")).toEqual(others);
  }, 60_000);

  it("une carte manquante, modifiée ou en trop : activation refusée, désactivation toujours possible", async () => {
    load();
    const card = await db.card.findUniqueOrThrow({ where: { code: "mc-030" } });
    await db.card.update({ where: { id: card.id }, data: { name: "Autre nom", active: true } });
    expect(activate().status).toBe(2);
    expect(await active()).toBe(1);
    await db.card.create({ data: { code: "mc-031", name: "En trop", rarity: "COMMON", setCode: "minecraft", active: true } });
    expect(load().status).toBe(2);
    expect((await db.card.findUniqueOrThrow({ where: { id: card.id } })).name).toBe("Autre nom");
    expect(deactivate().status).toBe(0);
    expect(await active()).toBe(0);
  }, 60_000);

  it("une carte possédée reste dans l'inventaire après la désactivation", async () => {
    load();
    activate();
    const community = await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } });
    const user = await db.user.create({ data: { discordId: "cartes-prod-1", discordName: "Joueur fictif" } });
    const card = await db.card.findUniqueOrThrow({ where: { code: "mc-001" } });
    await db.cardInventory.create({ data: { communityId: community.id, userId: user.id, cardId: card.id, quantity: 2 } });
    deactivate();
    expect(await db.cardInventory.findMany({ select: { cardId: true, quantity: true } })).toEqual([{ cardId: card.id, quantity: 2 }]);
  }, 60_000);

  it("base injoignable : ni hôte, ni rôle, ni mot de passe dans la sortie", () => {
    const result = run({ CARDS_PRODUCTION_DATABASE_URL: `${"postgresql:"}//role-fictif:secret-fictif@127.0.0.1:1/gamenight_x` });
    expect(result.status).toBe(1);
    expect(result.output).not.toMatch(/role-fictif|secret-fictif|postgresql:|127\.0\.0\.1/);
  }, 60_000);
});
