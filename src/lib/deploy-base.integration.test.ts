// @vitest-environment node
// Copie de base et essai de restauration du serveur maison (H03), entre deux bases LOCALES jetables.
// Il faut psql, pg_dump et pg_restore sur la machine qui lance le test.
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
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

  // #1119 : sans limite, les journaux de Docker remplissent le disque.
  it("chaque service limite la taille de ses journaux", () => {
    expect(compose).toContain('options: { max-size: "10m", max-file: "3" }');
    expect(compose.match(/^    logging: \*journaux$/gm)).toHaveLength(compose.split("\nservices:\n")[1].split("\nvolumes:\n")[0].match(/^  \w+:$/gm)!.length);
  });

  it("le volume couvre le dossier des données (emplacement officiel de l'image 18)", () => {
    expect(compose).toContain("- donnees:/var/lib/postgresql\n");
    expect(compose).toContain("PGDATA: /var/lib/postgresql/18/docker\n");
  });
});

describe("app-env.modele", () => {
  // Posées par la machine, l'hébergeur ou les tests : rien à recopier sur le serveur.
  const HORS_SUJET = /^(NODE_ENV|GAMENIGHT_WEB_ONLY|NEXT_RUNTIME|NEXT_PUBLIC_DISCORD_ACTIVITY_CLIENT_ID|RECETTE_E2E|TEST_DATABASE_URL|VERCEL\w*)$/;

  // Interrupteurs lus par du code qui arrive avec d'autres PR : la garde ci-dessous ne les verrait qu'après leur fusion.
  it("cite les interrupteurs des autres PR du 1er janvier, éteints", () => {
    const modele = readFileSync(path.join(DEPLOY, "app-env.modele"), "utf8");
    const noms = "APP_THEMES APP_UPDATE_ANNOUNCE ASSISTANT BOOSTER_SPECTACLE CARD_EXCLUSIVE_UNLOCK CARD_EXTRAS CARD_PITY CARD_RARITY_FX CARD_TRADES DISCORD_BOOSTER DISCORD_RANK_ROLES FACTION_WAR FRIEND_CARD GRADE_SHELVES MINI_GAMES PROFILE_HIGHLIGHTS TOWER_COSMETICS VOICE_PARTY";
    expect(noms.split(" ").filter((nom) => !modele.includes(`\n# ${nom}_ENABLED=\n`))).toEqual([]);
  });

  it("cite chaque variable que l'application lit, même par une constante", () => {
    const modele = readFileSync(path.join(DEPLOY, "app-env.modele"), "utf8");
    const src = path.resolve(__dirname, "..");
    const lues = (readdirSync(src, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
      .flatMap((f) => [...readFileSync(path.join(src, f), "utf8").matchAll(/(?:process\.env|\benv)\.([A-Z][A-Z0-9_]+)|(?:ENV_VAR|_FLAG)\s*=\s*"([A-Z0-9_]+)"/g)])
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
  let majeure: string;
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
      env: { PATH: process.env.PATH, GN_SAUVEGARDES: dossier, SOURCE_DATABASE_URL: url(SOURCE), CIBLE_DATABASE_URL: url(CIBLE), GN_APPLI: "127.0.0.1:1", ...(outils && { GN_PG_BIN: outils }), ...env } as unknown as NodeJS.ProcessEnv,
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
    majeure = String(Math.floor(Number(psql("postgres", "show server_version_num")) / 10_000));
    outils = outilsDeLaVersion(majeure);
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

  const rienEfface = (code: number | null, sortie: string, avant: number) => {
    expect(code, sortie).toBe(2);
    expect(sortie).toContain("l'application tourne");
    expect(psql(CIBLE, "select count(*) from jeu")).toBe("26");
    expect(fichiers("")).toHaveLength(avant);
  };

  it("--remplacer refuse si l'application tourne, même sans aucune connexion à la base", async () => {
    expect(psql("postgres", `select count(*) from pg_stat_activity where datname='${CIBLE}' and backend_type='client backend'`)).toBe("0");
    const avant = fichiers("").length;
    const application = createServer();
    await new Promise<void>((ok) => application.listen(0, "127.0.0.1", ok));
    try {
      const GN_APPLI = `127.0.0.1:${(application.address() as AddressInfo).port}`;
      const { code, sortie } = lancer("copie-base.sh", ["--executer", "--remplacer", `--confirmation=EFFACER ET ECRIRE DANS ${CIBLE}`], { GN_APPLI });
      rienEfface(code, sortie, avant);
    } finally {
      application.close();
    }
  });

  // Sur le réseau de compose, le nom « app » n'existe que si son conteneur est en marche, même avant qu'il n'écoute.
  it("--remplacer refuse par défaut si le nom « app » se résout, sans attendre qu'elle réponde", () => {
    const reseau = mkdtempSync(path.join(faux, "reseau-")); // à part : « faux » contient aussi un pg_dump factice
    writeFileSync(path.join(reseau, "getent"), '#!/bin/sh\n[ "$2" = app ]\n', { mode: 0o755 });
    const avant = fichiers("").length;
    try {
      const { code, sortie } = lancer("copie-base.sh", ["--executer", "--remplacer", `--confirmation=EFFACER ET ECRIRE DANS ${CIBLE}`], { GN_APPLI: "", PATH: `${reseau}:${process.env.PATH}` });
      rienEfface(code, sortie, avant);
    } finally {
      rmSync(reseau, { recursive: true });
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

  // Sauvegarde planifiée : sa purge efface des données personnelles, jamais avant qu'une nouvelle sauvegarde ait réussi.
  const vieillir = (nom: string, jours: number) => {
    const chemin = path.join(dossier, nom);
    if (!existsSync(chemin)) writeFileSync(chemin, "x");
    const date = new Date(Date.now() - jours * 86_400_000);
    utimesSync(chemin, date, date);
  };
  const sauvegarder = (env: Record<string, string> = {}) => lancer("sauvegarde.sh", [], env);

  it("sauvegarde : fichier restaurable, puis efface les .dump de plus de 30 jours seulement", () => {
    for (const [nom, jours] of [["auto-vieux.dump", 31], ["copie-vieux.dump", 90], ["avant-remplacement-vieux.dump", 31], ["coupe.dump.partiel", 2], ["recent.dump", 29], ["notes.txt", 90]] as const) vieillir(nom, jours);
    const { code, sortie } = sauvegarder();
    expect(code, sortie).toBe(0);
    const reste = fichiers("");
    for (const nom of ["auto-vieux.dump", "copie-vieux.dump", "avant-remplacement-vieux.dump", "coupe.dump.partiel"]) expect(reste).not.toContain(nom);
    expect(reste).toContain("recent.dump");
    expect(reste).toContain("notes.txt");
    const nouvelle = sortie.match(/Sauvegarde OK : (.+\.dump)/)![1];
    const essai = lancer("essai-restauration.sh", ["--executer", "--confirmation=TESTER LA RESTAURATION", `--fichier=${nouvelle}`]);
    expect(essai.sortie).toContain("3 tables, 33 lignes");
  });

  it("sauvegarde ratée ou réglage trop court : rien n'est effacé, aucun fichier à moitié écrit", () => {
    vieillir("dernier.dump", 200);
    mkdirSync(path.join(faux, "coupe-bin"));
    // pg_dump qui écrit un morceau puis échoue (disque plein, base coupée).
    writeFileSync(path.join(faux, "coupe-bin", "pg_dump"), `#!/bin/sh\n[ "$1" = --version ] && { echo "pg_dump (PostgreSQL) ${majeure}.0"; exit; }\nfor a; do case "$a" in --file=*) echo debut > "\${a#--file=}";; esac; done\nexit 1\n`, { mode: 0o755 });
    writeFileSync(path.join(faux, "coupe-bin", "pg_restore"), `#!/bin/sh\necho "pg_restore (PostgreSQL) ${majeure}.0"\n`, { mode: 0o755 });
    const avant = fichiers("").sort();
    const pannes: Record<string, string>[] = [{ GN_PG_BIN: path.join(faux, "coupe-bin") }, { GN_CONSERVATION_JOURS: "1" }, { CIBLE_DATABASE_URL: url("postgres") }];
    for (const env of pannes) {
      const { code, sortie } = sauvegarder(env);
      expect(code, sortie).not.toBe(0);
      expect(fichiers("").sort()).toEqual(avant);
    }
  });

  // #1115 : un disque plein laissait un fichier tronqué sous le nom d'une vraie sauvegarde.
  it.each([
    ["essai-restauration.sh", ["--executer", "--confirmation=TESTER LA RESTAURATION"]],
    ["copie-base.sh", ["--executer", "--remplacer", `--confirmation=EFFACER ET ECRIRE DANS ${CIBLE}`]],
  ])("%s : une copie coupée ne laisse aucun fichier", (script, args) => {
    const coupe = mkdtempSync(path.join(faux, "plein-"));
    writeFileSync(path.join(coupe, "pg_dump"), `#!/bin/sh\n[ "$1" = --version ] && { echo "pg_dump (PostgreSQL) ${majeure}.0"; exit; }\nfor a; do case "$a" in --file=*) echo debut > "\${a#--file=}";; esac; done\nexit 1\n`, { mode: 0o755 });
    writeFileSync(path.join(coupe, "pg_restore"), `#!/bin/sh\necho "pg_restore (PostgreSQL) ${majeure}.0"\n`, { mode: 0o755 });
    const avant = fichiers("").sort();
    const { code, sortie } = lancer(script, args, { GN_PG_BIN: coupe });
    expect(code, sortie).not.toBe(0);
    expect(fichiers("").sort()).toEqual(avant);
  });

  // #1116 : base arrêtée, le message accusait la version de PostgreSQL.
  it.each(["sauvegarde.sh", "essai-restauration.sh", "copie-base.sh"])("%s : base injoignable annoncée comme telle", (script) => {
    const eteinte = Object.assign(new URL(url(CIBLE)), { port: "1" }).toString();
    const { code, sortie } = lancer(script, [], { CIBLE_DATABASE_URL: eteinte });
    expect(code, sortie).toBe(2);
    expect(sortie).toContain("ne répond pas");
    expect(sortie).not.toContain("pg_dump est en");
  });

  // #1117 : remettre une sauvegarde dans la vraie base.
  describe("restaurer.sh", () => {
    const phrase = `--confirmation=REMPLACER ${CIBLE}`;
    const restaurer = (args: string[] = [], env: Record<string, string> = {}) => lancer("restaurer.sh", args, env);
    let bonne: string;

    // #1177 : la sauvegarde de 4 h 20 s'affichait 03:20.
    it("la liste donne l'heure de Paris, et le dit", () => {
      const fichier = path.join(dossier, "heure.dump");
      writeFileSync(fichier, "x");
      utimesSync(fichier, new Date("2026-07-01T02:20:00Z"), new Date("2026-07-01T02:20:00Z"));
      const { sortie } = restaurer([], { TZ: "UTC" });
      rmSync(fichier);
      expect(sortie).toContain("heure de Paris");
      expect(sortie).toContain("2026-07-01 04:20");
    });

    it("remet la sauvegarde, après essai et copie de la base actuelle", () => {
      expect(remplacer().code).toBe(0);
      bonne = lancer("sauvegarde.sh").sortie.match(/Sauvegarde OK : (.+\.dump)/)![1];
      psql(CIBLE, "delete from avis; delete from jeu");
      expect(restaurer().sortie).toContain(bonne);
      const essai = restaurer([`--fichier=${bonne}`]);
      expect(essai.sortie).toContain("ESSAI : rien n'a été écrit");
      expect(restaurer([`--fichier=${bonne}`, "--executer", "--confirmation=oui"]).code).toBe(2);
      expect(psql(CIBLE, "select count(*) from jeu")).toBe("0");
      const { code, sortie } = restaurer([`--fichier=${bonne}`, "--executer", phrase]);
      expect(code, sortie).toBe(0);
      expect(sortie).toContain("BASE RESTAURÉE : 3 tables, 33 lignes");
      expect(psql(CIBLE, "select count(*) from jeu")).toBe("25");
      expect(fichiers("avant-restauration-")).toHaveLength(1);
      expect(psql("postgres", `select count(*) from pg_database where datname='${CIBLE}_restauration'`)).toBe("0");
    });

    it("base entièrement perdue : elle est recréée", () => {
      psql("postgres", `drop database ${CIBLE} with (force)`);
      const { code, sortie } = restaurer([`--fichier=${bonne}`, "--executer", phrase]);
      expect(code, sortie).toBe(0);
      expect(psql(CIBLE, "select count(*) from jeu")).toBe("25");
    });

    it("fichier tronqué ou application allumée : la base actuelle reste intacte", async () => {
      psql(CIBLE, "insert into jeu (nom) values ('à garder')");
      const tronque = path.join(dossier, "tronque.dump");
      writeFileSync(tronque, readFileSync(bonne).subarray(0, 900));
      const abime = restaurer([`--fichier=${tronque}`, "--executer", phrase]);
      expect(abime.code, abime.sortie).toBe(2);
      expect(abime.sortie).toContain("abîmée");
      const application = createServer();
      await new Promise<void>((ok) => application.listen(0, "127.0.0.1", ok));
      try {
        const GN_APPLI = `127.0.0.1:${(application.address() as AddressInfo).port}`;
        const allumee = restaurer([`--fichier=${bonne}`, "--executer", phrase], { GN_APPLI });
        expect(allumee.code, allumee.sortie).toBe(2);
        expect(allumee.sortie).toContain("l'application tourne");
      } finally {
        application.close();
      }
      expect(psql(CIBLE, "select count(*) from jeu")).toBe("26");
      rmSync(tronque);
    });

    // Outils qui marchent, sauf ce que le test ajoute à « pg_dump » au moment de la copie de la base actuelle.
    function outilsAvec(avantCopie: string) {
      const vrai = (outil: string) => {
        if (outils) return path.join(outils, outil);
        const versionne = `/usr/lib/postgresql/${majeure}/bin/${outil}`;
        return existsSync(versionne) ? versionne : spawnSync("sh", ["-c", `command -v ${outil}`], { encoding: "utf8" }).stdout.trim();
      };
      const bin = mkdtempSync(path.join(faux, "essai-"));
      writeFileSync(path.join(bin, "pg_dump"), `#!/bin/sh\n[ "$1" = --version ] && exec ${vrai("pg_dump")} --version\n${avantCopie}\nexec ${vrai("pg_dump")} "$@"\n`, { mode: 0o755 });
      writeFileSync(path.join(bin, "pg_restore"), `#!/bin/sh\nexec ${vrai("pg_restore")} "$@"\n`, { mode: 0o755 });
      return bin;
    }
    const intacte = () => expect(psql(CIBLE, "select count(*) from jeu")).toBe("26");
    const basesDeTravail = () => psql("postgres", `select count(*) from pg_database where datname like '${CIBLE}\\_%'`);

    // #1187 : une ancienne base restée après une coupure n'était jamais signalée.
    it("l'essai signale une ancienne base restée de côté et la place nécessaire", () => {
      const restee = `${CIBLE}_ancienne_20260101000000`;
      psql("postgres", `create database ${restee}`);
      try {
        const { sortie } = restaurer([`--fichier=${bonne}`]);
        expect(sortie).toContain(restee);
        expect(sortie).toContain(`drop database ${restee}`);
        expect(sortie).toMatch(/Place libre nécessaire : au moins \d+ Mo/);
      } finally {
        psql("postgres", `drop database ${restee}`);
      }
    });

    // #1187 : PostgreSQL arrêté en route, code 2 sans « REFUS » : aucune phrase ne concluait.
    it("échec en code 2 pendant la restauration : « ÉCHEC » est quand même écrit", () => {
      const bin = outilsAvec("");
      const restore = path.join(bin, "pg_restore");
      writeFileSync(restore, readFileSync(restore, "utf8").replace("\n", '\ncase "$*" in *--dbname=*) echo "Connection refused" >&2; exit 2;; esac\n'));
      const { code, sortie } = restaurer([`--fichier=${bonne}`, "--executer", phrase], { GN_PG_BIN: bin });
      expect(code, sortie).not.toBe(0);
      expect(sortie).toContain("ÉCHEC");
      intacte();
    });

    // #1155 : la copie de la base actuelle échouait et la base était quand même effacée.
    it("copie de la base actuelle impossible : elle n'est pas touchée", () => {
      const avant = fichiers("avant-restauration-");
      const GN_PG_BIN = outilsAvec(`for a; do case "$a" in --file=*) echo debut > "${"$"}{a#--file=}";; esac; done\necho "No space left on device" >&2; exit 1`);
      const { code, sortie } = restaurer([`--fichier=${bonne}`, "--executer", phrase], { GN_PG_BIN });
      expect(code, sortie).toBe(2);
      expect(sortie).toContain("n'a pas été touchée");
      expect(sortie).not.toContain("BASE RESTAURÉE");
      intacte();
      expect(fichiers("avant-restauration-")).toEqual(avant);
      expect(basesDeTravail()).toBe("0");
    });

    // #1156 : deux lancements en même temps pouvaient laisser une base vide.
    it("un second lancement pendant une restauration est refusé", () => {
      const r = spawnSync("flock", [dossier, "bash", path.join(DEPLOY, "restaurer.sh"), `--fichier=${bonne}`, "--executer", phrase], {
        encoding: "utf8",
        env: { PATH: process.env.PATH, GN_SAUVEGARDES: dossier, CIBLE_DATABASE_URL: url(CIBLE), GN_APPLI: "127.0.0.1:1", ...(outils && { GN_PG_BIN: outils }) } as unknown as NodeJS.ProcessEnv,
      });
      expect(r.status, r.stdout + r.stderr).toBe(2);
      expect(r.stderr).toContain("déjà en cours");
      intacte();
    });

    // #1156 : une connexion sur la base restaurée au moment de l'échange faisait tout perdre.
    it("la base restaurée ne peut pas prendre la place : la base actuelle reste", () => {
      const GN_PG_BIN = outilsAvec(`psql -X -d '${url(`${CIBLE}_restauration`)}' -c 'select pg_sleep(30)' >/dev/null 2>&1 &\nsleep 1`);
      const { code, sortie } = restaurer([`--fichier=${bonne}`, "--executer", phrase], { GN_PG_BIN });
      expect(code, sortie).toBe(2);
      expect(sortie).toContain("a été remise");
      intacte();
      expect(basesDeTravail()).toBe("0");
    });
  });

  it("un fichier abîmé fait échouer l'essai", () => {
    const { code } = lancer("essai-restauration.sh", ["--executer", "--confirmation=TESTER LA RESTAURATION", `--fichier=${path.join(DEPLOY, "lib-base.sh")}`]);
    expect(code).not.toBe(0);
  });
});
