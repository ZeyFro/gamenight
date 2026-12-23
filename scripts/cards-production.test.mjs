import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { ACTIONS, assertExpectedFile, readRequest, targetLabel } from "./cards-production-lib.mjs";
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

  it("chaque action exige sa propre phrase", () => {
    const { label } = readRequest(remote);
    for (const [action, phrase] of Object.entries(ACTIONS).filter(([, value]) => value)) {
      const env = { ...remote, CARDS_ACTION: action, CARDS_CONFIRM_DATABASE: label };
      expect(readRequest({ ...env, CARDS_CONFIRM_ACTION: phrase }).action).toBe(action);
      for (const other of ["", phrase.toLowerCase(), ...Object.values(ACTIONS).filter((value) => value && value !== phrase)]) {
        expect(() => readRequest({ ...env, CARDS_CONFIRM_ACTION: other })).toThrow(RefusalError);
      }
    }
  });

  it("le fichier du dépôt a bien les 30 cartes attendues ; un écart est refusé", () => {
    const cards = JSON.parse(readFileSync("data/cartes/minecraft.json", "utf8"));
    expect(() => assertExpectedFile(cards)).not.toThrow();
    expect(() => assertExpectedFile(cards.slice(1))).toThrow(RefusalError);
    expect(() => assertExpectedFile([{ ...cards[0], rarity: "RARE" }, ...cards.slice(1)])).toThrow(RefusalError);
  });
});

describe("workflow Cartes Minecraft Production", () => {
  it("manuel, depuis main, essai par défaut, jamais en même temps qu'une migration", () => {
    expect(Object.keys(workflow.on)).toEqual(["workflow_dispatch"]);
    const { action, confirm_database: base, confirm_action: phrase } = workflow.on.workflow_dispatch.inputs;
    expect(action.default).toBe("essai");
    expect(action.options).toEqual(Object.keys(ACTIONS));
    expect([base.default, phrase.default]).toEqual(["", ""]);
    expect(job.if).toContain("refs/heads/main");
    expect(job.environment).toBe("production-migrations");
    expect(workflow.permissions).toEqual({ contents: "read" });
    expect(workflow.concurrency).toEqual({ group: "migrate-production", "cancel-in-progress": false });
  });

  it("secret limité à une étape, saisies jamais recopiées dans un script, rien de secret affiché", () => {
    expect(job.env).toBeUndefined();
    const withSecret = job.steps.filter((step) => JSON.stringify(step).includes(SECRET));
    expect(withSecret).toHaveLength(1);
    expect(withSecret[0].run).toContain("scripts/cards-production.mjs");
    for (const { run = "" } of job.steps) expect(run).not.toMatch(/\$\{\{|set -x|--verbose|DATABASE_URL/);
  });
});
