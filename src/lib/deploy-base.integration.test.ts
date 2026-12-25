// @vitest-environment node
// Copie de base et essai de restauration du serveur maison (H03), entre deux bases LOCALES jetables.
// Il faut psql, pg_dump et pg_restore sur la machine qui lance le test.
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const DEPLOY = path.resolve(__dirname, "../../deploy");
const BASE = process.env.TEST_DATABASE_URL;
const SOURCE = `gn_outils_source_${process.pid}`;
const CIBLE = `gn_outils_cible_${process.pid}`;

// Sans base : la version et le volume de compose.yaml. Un volume mal placé perd la base à la recréation du conteneur.
describe("compose.yaml : PostgreSQL 18", () => {
  const compose = readFileSync(path.join(DEPLOY, "compose.yaml"), "utf8");

  it("base et outils sont en 18, comme Neon, sans variable qui changerait la version seule", () => {
    expect(compose.match(/image: postgres:\S+/g)).toEqual(["image: postgres:18-bookworm", "image: postgres:18-bookworm"]);
  });

  it("le volume couvre le dossier des données (emplacement officiel de l'image 18)", () => {
    expect(compose).toContain("- donnees:/var/lib/postgresql\n");
    expect(compose).toContain("PGDATA: /var/lib/postgresql/18/docker\n");
  });
});

describe("app-env.modele", () => {
  // Posées par la machine, l'hébergeur ou les tests : rien à recopier sur le serveur.
  const HORS_SUJET = /^(NODE_ENV|NEXT_RUNTIME|NEXT_PUBLIC_DISCORD_ACTIVITY_CLIENT_ID|RECETTE_E2E|TEST_DATABASE_URL|VERCEL\w*|DISCORD_BOOSTER_ENABLED)$/;

  it("cite chaque variable que l'application lit, même par une constante", () => {
    const modele = readFileSync(path.join(DEPLOY, "app-env.modele"), "utf8");
    const src = path.resolve(__dirname, "..");
    const lues = (readdirSync(src, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
      .flatMap((f) => [...readFileSync(path.join(src, f), "utf8").matchAll(/process\.env\.([A-Z][A-Z0-9_]+)|(?:ENV_VAR|_FLAG)\s*=\s*"([A-Z0-9_]+)"/g)])
      .map((m) => m[1] ?? m[2])
      .filter((nom) => !HORS_SUJET.test(nom));
    expect(lues).toContain("DISCORD_TOKEN_ENCRYPTION_KEY");
    expect([...new Set(lues)].filter((nom) => !modele.includes(`# ${nom}=`))).toEqual([]);
  });
});

describe.skipIf(!BASE)("copie et restauration de base", { timeout: 60_000 }, () => {
  const url = (base: string) => Object.assign(new URL(BASE!), { pathname: `/${base}`, search: "" }).toString();
  const psql = (base: string, requete: string) => {
    const r = spawnSync("psql", ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-d", url(base), "-c", requete], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(r.stderr);
    return r.stdout.trim();
  };
  let dossier: string;
  let outils: string | undefined; // GN_PG_BIN
  let faux: string;

  // Outils de la version du serveur. Si la machine n'en a pas (CI : client plus récent que le serveur 16),
  // ils viennent de l'image officielle de cette version ; les réglages PG* passent par leur nom, sans valeur.
  function outilsDeLaVersion(majeure: string) {
    const locale = spawnSync("pg_dump", ["--version"], { encoding: "utf8" }).stdout.match(/\d+/)?.[0];
    if (locale === majeure || existsSync(`/usr/lib/postgresql/${majeure}/bin/pg_dump`)) return undefined;
    const bin = path.join(dossier, "outils");
    mkdirSync(bin);
    const variables = ["HOST", "PORT", "USER", "PASSWORD", "DATABASE", "SSLMODE", "CHANNELBINDING", "OPTIONS", "CONNECT_TIMEOUT"].map((v) => `-e PG${v}`).join(" ");
    for (const outil of ["pg_dump", "pg_restore"]) {
      writeFileSync(path.join(bin, outil), `#!/bin/sh\nexec docker run --rm --network host --user "$(id -u):$(id -g)" ${variables} -v "${dossier}:${dossier}" -v "${DEPLOY}:${DEPLOY}:ro" postgres:${majeure}-alpine ${outil} "$@"\n`);
      chmodSync(path.join(bin, outil), 0o755);
    }
    return bin;
  }

  function lancer(script: string, args: string[] = [], env: Record<string, string> = {}) {
    const r = spawnSync("bash", [path.join(DEPLOY, script), ...args], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, GN_SAUVEGARDES: dossier, SOURCE_DATABASE_URL: url(SOURCE), CIBLE_DATABASE_URL: url(CIBLE), ...(outils && { GN_PG_BIN: outils }), ...env } as unknown as NodeJS.ProcessEnv,
    });
    return { code: r.status, sortie: r.stdout + r.stderr };
  }
  const copier = (...args: string[]) => lancer("copie-base.sh", args);
  const executer = ["--executer", `--confirmation=ECRIRE DANS ${CIBLE}`];
  const cibleExiste = () => psql("postgres", `select count(*) from pg_database where datname='${CIBLE}'`) === "1";
  const empreinteSource = () => psql(SOURCE, "select (select count(*) from jeu), (select count(*) from avis), (select last_value from jeu_id_seq)");

  beforeAll(() => {
    dossier = mkdtempSync(path.join(tmpdir(), "gn-base-"));
    faux = mkdtempSync(path.join(tmpdir(), "gn-faux-outils-"));
    for (const outil of ["pg_dump", "pg_restore"]) writeFileSync(path.join(faux, outil), `#!/bin/sh\necho "${outil} (PostgreSQL) 99.0"\n`, { mode: 0o755 });
    outils = outilsDeLaVersion(String(Math.floor(Number(psql("postgres", "show server_version_num")) / 10_000)));
    psql("postgres", `create database ${SOURCE}`);
    psql(SOURCE, `
      create table jeu (id serial primary key, nom text not null);
      create table avis (id serial primary key, jeu_id int not null references jeu(id), note int);
      create index avis_jeu on avis(jeu_id);
      create table _prisma_migrations (migration_name text, finished_at timestamptz);
      insert into _prisma_migrations values ('init', now());
      insert into jeu (nom) select 'jeu ' || g from generate_series(1, 25) g;
      insert into avis (jeu_id, note) select 1, g from generate_series(1, 7) g;`);
  });
  afterAll(() => {
    for (const base of [SOURCE, CIBLE, "gamenight_essai_restauration"]) psql("postgres", `drop database if exists ${base} with (force)`);
    rmSync(dossier, { recursive: true, force: true });
    rmSync(faux, { recursive: true, force: true });
  });

  it("essai par défaut : rien n'est écrit", () => {
    const { code, sortie } = copier();
    expect(code, sortie).toBe(0);
    expect(sortie).toContain("ESSAI : rien n'a été écrit");
    expect(sortie).toContain("3 tables, 33 lignes");
    expect(cibleExiste()).toBe(false);
    expect(readdirSync(dossier).filter((f) => f.endsWith(".dump"))).toEqual([]);
  });

  it("refuse des outils d'une autre version que le serveur, avant d'écrire", () => {
    for (const [script, args] of [["copie-base.sh", executer], ["essai-restauration.sh", ["--executer", "--confirmation=TESTER LA RESTAURATION"]]] as const) {
      const { code, sortie } = lancer(script, [...args], { GN_PG_BIN: faux, CIBLE_DATABASE_URL: url(script === "copie-base.sh" ? CIBLE : SOURCE) });
      expect(code, sortie).toBe(2);
      expect(sortie).toContain("pg_dump est en 99");
      expect(sortie).toContain("Rien n'a été écrit");
    }
    expect(cibleExiste()).toBe(false);
    expect(readdirSync(dossier).filter((f) => f.endsWith(".dump"))).toEqual([]);
  });

  it("refuse sans la phrase exacte", () => {
    for (const args of [["--executer"], ["--executer", "--confirmation=ecrire dans " + CIBLE], ["--executer", "--confirmation=oui"]]) {
      expect(copier(...args).code).toBe(2);
    }
    expect(cibleExiste()).toBe(false);
  });

  it("refuse une cible distante, identique à la source, ou une source « pooler »", () => {
    // Hôtes distants fabriqués à partir de l'URL locale : aucune adresse de base hébergée n'est écrite dans src.
    const ailleurs = (hostname: string) => Object.assign(new URL(url(CIBLE)), { hostname }).toString();
    const distante = ailleurs("db.exemple.invalid");
    expect(lancer("copie-base.sh", executer, { CIBLE_DATABASE_URL: distante }).sortie).toContain("doit être sur ce serveur");
    expect(lancer("copie-base.sh", executer, { CIBLE_DATABASE_URL: url(SOURCE) }).sortie).toContain("même base");
    expect(lancer("copie-base.sh", [], { SOURCE_DATABASE_URL: ailleurs("base-pooler.exemple.invalid") }).sortie).toContain("DIRECTE");
  });

  it("copie, contrôle les comptages, et n'écrit pas dans la source", () => {
    const avant = empreinteSource();
    const { code, sortie } = copier(...executer);
    expect(code, sortie).toBe(0);
    expect(sortie).toContain("CONTRÔLES OK : 3 tables, 33 lignes");
    expect(psql(CIBLE, "select count(*) from jeu")).toBe("25");
    expect(psql(CIBLE, "insert into jeu (nom) values ('suivant') returning id")).toBe("26");
    expect(empreinteSource()).toBe(avant);
    expect(readdirSync(dossier).filter((f) => f.startsWith("copie-"))).toHaveLength(1);
  });

  it("une cible remplie exige --remplacer et sa propre phrase", () => {
    expect(copier(...executer).sortie).toContain("--remplacer");
    expect(copier("--executer", "--remplacer", `--confirmation=ECRIRE DANS ${CIBLE}`).code).toBe(2);
    expect(psql(CIBLE, "select count(*) from jeu")).toBe("26");
    const { code, sortie } = copier("--executer", "--remplacer", `--confirmation=EFFACER ET ECRIRE DANS ${CIBLE}`);
    expect(code, sortie).toBe(0);
    expect(psql(CIBLE, "select count(*) from jeu")).toBe("25");
  });

  const remplacer = () => copier("--executer", "--remplacer", `--confirmation=EFFACER ET ECRIRE DANS ${CIBLE}`);
  const fichiers = (debut: string) => readdirSync(dossier).filter((f) => f.startsWith(debut));

  it("--remplacer sauvegarde la cible avant de l'effacer : ce qui a été écrit après la bascule reste récupérable", () => {
    psql(CIBLE, "insert into jeu (nom) select 'après bascule ' || g from generate_series(1, 10) g");
    const { code, sortie } = remplacer();
    expect(code, sortie).toBe(0);
    expect(psql(CIBLE, "select count(*) from jeu")).toBe("25");
    const sauvegarde = fichiers("avant-remplacement-").sort().at(-1)!;
    expect(sortie).toContain(sauvegarde);
    const essai = lancer("essai-restauration.sh", ["--executer", "--confirmation=TESTER LA RESTAURATION", `--fichier=${path.join(dossier, sauvegarde)}`]);
    expect(essai.sortie).toContain("3 tables, 43 lignes");
  });

  it("--remplacer refuse une base qu'une application utilise, sans rien effacer", async () => {
    psql(CIBLE, "insert into jeu (nom) values ('écrit par un membre')");
    const avant = fichiers("").length;
    const application = spawn("psql", ["-X", "-q", "-d", url(CIBLE), "-c", "select pg_sleep(30)"], { stdio: "ignore" });
    try {
      for (let i = 0; i < 50 && psql("postgres", `select count(*) from pg_stat_activity where datname='${CIBLE}'`) === "0"; i++) await new Promise((ok) => setTimeout(ok, 100));
      const { code, sortie } = remplacer();
      expect(code, sortie).toBe(2);
      expect(sortie).toContain("connexion");
      expect(psql(CIBLE, "select count(*) from jeu")).toBe("26");
      expect(fichiers("")).toHaveLength(avant);
    } finally {
      application.kill();
      psql("postgres", `select pg_terminate_backend(pid) from pg_stat_activity where datname='${CIBLE}'`);
    }
  });

  it("mot de passe contenant @ : refusé sans en afficher un morceau", () => {
    const { code, sortie } = lancer("copie-base.sh", [], { SOURCE_DATABASE_URL: ["postgresql:/", "/utilisateur:debut@milieu-secret@", new URL(BASE!).host, "/x"].join("") });
    expect(code).toBe(2);
    expect(sortie).not.toContain("milieu-secret");
    expect(sortie).toContain("%40");
  });

  it("essai de restauration : essai, refus, puis restauration identique et base jetable supprimée", () => {
    expect(remplacer().code).toBe(0);
    const essai = lancer("essai-restauration.sh");
    expect(essai.sortie).toContain("ESSAI : rien n'a été écrit");
    expect(lancer("essai-restauration.sh", ["--executer"]).code).toBe(2);
    const { code, sortie } = lancer("essai-restauration.sh", ["--executer", "--confirmation=TESTER LA RESTAURATION"]);
    expect(code, sortie).toBe(0);
    expect(sortie).toContain("RESTAURATION OK : 3 tables, 33 lignes, 1 migrations. Identique");
    expect(psql("postgres", "select count(*) from pg_database where datname='gamenight_essai_restauration'")).toBe("0");
    expect(psql(CIBLE, "select count(*) from jeu")).toBe("25");
  });

  it("un fichier abîmé fait échouer l'essai", () => {
    const { code } = lancer("essai-restauration.sh", ["--executer", "--confirmation=TESTER LA RESTAURATION", `--fichier=${path.join(DEPLOY, "lib-base.sh")}`]);
    expect(code).not.toBe(0);
  });
});
