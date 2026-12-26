import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { GAMES, findGame } from "./cards-games.mjs";
import { ACTIONS, assertExpectedFile, confirmPhrase, readRequest, targetLabel } from "./cards-production-lib.mjs";
import { RefusalError, parseTarget } from "./db-migrate-lib.mjs";

const workflow = createRequire(import.meta.url)("js-yaml").load(readFileSync(".github/workflows/cards-production.yml", "utf8"));
const job = workflow.jobs.cards;
const SECRET = "PRODUCTION_MIGRATION_DATABASE_URL";
const url = (host) => `${"postgresql:"}//role:secret-fictif@${host}/appdb`;
const remote = { CARDS_PRODUCTION_DATABASE_URL: url("ep-fictif.example.invalid"), GITHUB_ACTIONS: "true", GITHUB_REF: "refs/heads/main" };

describe("cards-production : cible et confirmations", () => {
  it("base distante : seulement dans GitHub Actions, sur main, en connexion directe", () => {
    expect(readRequest(remote).action).toBe("essai");
    for (const env of [
      { GITHUB_ACTIONS: undefined }, { GITHUB_REF: "refs/heads/autre" }, { CARDS_PRODUCTION_DATABASE_URL: "" },
      { CARDS_PRODUCTION_DATABASE_URL: url("ep-fictif-pooler.example.invalid") }, { CARDS_PRODUCTION_DATABASE_URL: "illisible" },
    ]) expect(() => readRequest({ ...remote, ...env })).toThrow(RefusalError);
  });

  it("deux bases de même nom ont deux identifiants ; l'hôte n'y figure pas", () => {
    const [a, b] = ["ep-un.example.invalid", "ep-deux.example.invalid"].map((host) => targetLabel(parseTarget(url(host))));
    expect(a).not.toBe(b);
    expect(a).toMatch(/^appdb-[0-9a-f]{8}$/);
  });

  it("chaque action et chaque jeu exigent leur propre phrase", () => {
    const { label } = readRequest(remote);
    const writes = Object.keys(ACTIONS).filter((action) => ACTIONS[action]);
    const all = [findGame("minecraft"), findGame("GTA 5")].flatMap((game) => writes.map((action) => ({ action, game, phrase: confirmPhrase(action, game) })));
    expect(all.map((entry) => entry.phrase)).toContain("IMPORTER GTA 5");
    for (const { action, game, phrase } of all) {
      const env = { ...remote, CARDS_GAME: game.slug, CARDS_ACTION: action, CARDS_CONFIRM_DATABASE: label };
      expect(readRequest({ ...env, CARDS_CONFIRM_ACTION: phrase }).game.slug).toBe(game.slug);
      for (const other of ["", phrase.toLowerCase(), ...all.map((entry) => entry.phrase).filter((value) => value !== phrase)]) {
        expect(() => readRequest({ ...env, CARDS_CONFIRM_ACTION: other })).toThrow(RefusalError);
      }
    }
    expect(() => readRequest({ ...remote, CARDS_GAME: "../minecraft" })).toThrow(RefusalError);
  });

  it("le fichier doit être celui du jeu choisi", () => {
    const cards = JSON.parse(readFileSync("data/cartes/minecraft.json", "utf8"));
    const minecraft = findGame("minecraft");
    expect(() => assertExpectedFile(cards, minecraft)).not.toThrow();
    expect(() => assertExpectedFile(cards, findGame("gta-5"))).toThrow(RefusalError);
    for (const change of [{ set: "gta-5" }, { game: "Minecraf" }, { code: "gta5-001" }, { image: "/cartes/gta-5/mc-001.webp" }]) {
      expect(() => assertExpectedFile([{ ...cards[0], ...change }, ...cards.slice(1)], minecraft)).toThrow(RefusalError);
    }
  });
});

describe("workflow Cartes Production", () => {
  it("manuel, depuis main, essai par défaut, jamais en même temps qu'une migration", () => {
    expect(Object.keys(workflow.on)).toEqual(["workflow_dispatch"]);
    const { action, confirm_database: base, confirm_action: phrase } = workflow.on.workflow_dispatch.inputs;
    expect(action.default).toBe("essai");
    const { jeu } = workflow.on.workflow_dispatch.inputs;
    expect([jeu.type, jeu.default, jeu.options]).toEqual(["choice", "minecraft", GAMES.map((game) => game.slug)]);
    expect(job.steps.find((step) => step.env?.CARDS_GAME).env.CARDS_GAME).toBe("${{ inputs.jeu }}");
    expect(action.options).toEqual(Object.keys(ACTIONS));
    expect([base.default, phrase.default]).toEqual(["", ""]);
    expect(job.if).toContain("refs/heads/main");
    expect(job.environment).toBe("production-migrations");
    expect(workflow.permissions).toEqual({ contents: "read" });
    expect(workflow.concurrency).toEqual({ group: "migrate-production", "cancel-in-progress": false, queue: "max" });
  });

  it("secret limité à une étape, saisies jamais recopiées dans un script, rien de secret affiché", () => {
    expect(job.env).toBeUndefined();
    const withSecret = job.steps.filter((step) => JSON.stringify(step).includes(SECRET));
    expect(withSecret).toHaveLength(1);
    expect(withSecret[0].run).toContain("scripts/cards-production.mjs");
    for (const { run = "" } of job.steps) expect(run).not.toMatch(/\$\{\{|set -x|--verbose|DATABASE_URL/);
  });
});
