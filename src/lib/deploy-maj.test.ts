// @vitest-environment node
// Mise à jour du serveur maison (deploy/maj) : vrai git, vrai curl, faux Docker ; un seul faux serveur joue
// l'application (sa santé dépend de l'image « en marche ») et Telegram. Rien ne touche un vrai serveur.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

const DEPLOY = path.resolve(__dirname, "../../deploy");
const MAJ = path.join(DEPLOY, "maj/maj.sh");
const BOUTON = path.join(DEPLOY, "maj/telegram.mjs");
const JETON = ["123456", "faux-jeton"].join(":");
const SANTE = `faux-${process.pid}`;

const FAUX_DOCKER = `#!/usr/bin/env bash
e=$GN_FAUX
image() { case "$1" in gamenight-app:*) cat "$e/\${1#*:}" ;; *) echo "$1" ;; esac; }
echo "$*" >> "$e/journal"
case "$1" in
  inspect) cat "$e/running" ;;
  tag) image "$2" > "$e/\${3#*:}" ;;
  builder)
    # Un Docker ancien ne connaît pas --max-used-space : il le refuse et ne l'affiche pas dans son aide.
    if [ "$3" = --help ]; then
      [ -f "$e/docker-ancien" ] && echo "--keep-storage" || echo "--max-used-space"
    else
      [ ! -f "$e/docker-ancien" ] || [[ "$*" != *--max-used-space* ]] || { echo "unknown flag: --max-used-space" >&2; exit 125; }
    fi ;;
  compose)
    shift 3
    case "$*" in
      "ps -q app") [ ! -f "$e/running" ] || echo c-app ;;
      "ps -q db") echo c-db ;;
      *sauvegarde.sh) [ ! -f "$e/echec-sauvegarde" ] || exit 2; echo "Sauvegarde OK : /sauvegardes/auto-essai.dump" ;;
      "build app") [ ! -f "$e/echec-construction" ] || exit 1; echo "image-$(git -C "$GN_DIR/depot" rev-parse HEAD)" > "$e/local" ;;
      *"prisma migrate deploy") [ ! -f "$e/echec-migration" ] || exit 1; echo 'Applying migration 20300101000000_essai' ;;
      "up -d"*) cp "$e/local" "$e/running" ;;
      *) echo "commande inattendue : $*" >&2; exit 99 ;;
    esac ;;
  *) exit 99 ;;
esac
`;

let serveur: Server;
let port: number;
let racine: string;
let essai = 0;
let gn: string;
let faux: string;
let messages: string[] = [];
let malades: (image: string) => boolean;
let attendus: { update_id: number; [cle: string]: unknown }[] = [];
let appels: { methode: string; corps: Record<string, unknown> }[] = [];

beforeAll(async () => {
  racine = mkdtempSync(path.join(tmpdir(), "gn-maj-"));
  writeFileSync(path.join(racine, "docker"), FAUX_DOCKER);
  chmodSync(path.join(racine, "docker"), 0o755);
  serveur = createServer((req, res) => {
    let corps = "";
    req.on("data", (d) => (corps += d));
    req.on("end", () => {
      const api = req.url!.match(/^\/bot[^/]+\/(\w+)$/)?.[1];
      if (api && req.headers["content-type"] === "application/json") {
        const recu = JSON.parse(corps);
        let result: unknown = true;
        if (api === "getUpdates") result = attendus.filter((u) => u.update_id >= recu.offset);
        else appels.push({ methode: api, corps: recu });
        return void setTimeout(() => res.end(JSON.stringify({ ok: true, result })), 20);
      }
      if (api) {
        messages.push(new URLSearchParams(corps).get("text")!);
        return void res.end("{}");
      }
      const image = existsSync(path.join(faux, "running")) ? readFileSync(path.join(faux, "running"), "utf8").trim() : "";
      if (req.url === "/api/health" && req.headers.authorization !== `Bearer ${SANTE}`) return void res.writeHead(401).end();
      res.writeHead(malades(image) ? 503 : 200).end("{}");
    });
  });
  await new Promise<void>((ok) => serveur.listen(0, "127.0.0.1", ok));
  port = (serveur.address() as { port: number }).port;
});
afterAll(() => {
  serveur.close();
  rmSync(racine, { recursive: true, force: true });
});

function git(dossier: string, ...args: string[]) {
  const r = spawnSync("git", ["-C", dossier, "-c", "user.name=essai", "-c", "user.email=essai@invalid", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8" });
  expect(r.status, `git ${args.join(" ")} : ${r.stderr}`).toBe(0);
  return r.stdout.trim();
}
function commit(dossier: string, fichier: string, contenu = fichier) {
  mkdirSync(path.dirname(path.join(dossier, fichier)), { recursive: true });
  writeFileSync(path.join(dossier, fichier), contenu);
  git(dossier, "add", "-A");
  git(dossier, "commit", "-qm", fichier);
  return git(dossier, "rev-parse", "HEAD");
}

let ancien: string;
let nouveau: string;
const depot = () => path.join(gn, "depot");
const origine = () => path.join(gn, "origine");
const lire = (nom: string) => (existsSync(path.join(faux, nom)) ? readFileSync(path.join(faux, nom), "utf8").trim() : "");
const journal = () => lire("journal");
const poser = (nom: string) => writeFileSync(path.join(faux, nom), "");
const tete = () => git(depot(), "rev-parse", "HEAD");

beforeEach(() => {
  gn = path.join(racine, `gn-${++essai}`);
  faux = path.join(gn, "faux");
  mkdirSync(path.join(gn, "sauvegardes"), { recursive: true });
  mkdirSync(faux);
  mkdirSync(origine());
  git(origine(), "init", "-qb", "main");
  ancien = commit(origine(), "version");
  git(gn, "clone", "-q", origine(), depot());
  nouveau = commit(origine(), "prisma/migrations/20300101000000_essai/migration.sql", "select 1;");
  writeFileSync(path.join(gn, "app.env"), `GAMENIGHT_RUNTIME_MODE=primary\nHEALTH_CHECK_SECRET="${SANTE}"\n`);
  writeFileSync(path.join(gn, "sonde.env"), `TELEGRAM_BOT_TOKEN=${JETON}\nTELEGRAM_CHAT_ID=-42\nTELEGRAM_API_URL=http://127.0.0.1:${port}\n`);
  writeFileSync(path.join(faux, "running"), "image-ancienne\n");
  writeFileSync(path.join(faux, "local"), "image-perimee\n");
  writeFileSync(path.join(gn, "sauvegardes/secours-etat"), "x 1\n");
  messages = [];
  appels = [];
  attendus = [];
  malades = () => false;
});

function maj(script = MAJ) {
  return new Promise<{ code: number | null; sortie: string }>((ok) => {
    const p = spawn("bash", [script], {
      env: {
        PATH: process.env.PATH,
        GN_DIR: gn,
        GN_FAUX: faux,
        GN_DOCKER: path.join(racine, "docker"),
        GN_PORT: String(port),
        GN_ATTENTE: "0",
        GN_PAUSE: "0",
      } as unknown as NodeJS.ProcessEnv,
    });
    let sortie = "";
    p.stdout.on("data", (d) => (sortie += d));
    p.stderr.on("data", (d) => (sortie += d));
    p.on("close", (code) => ok({ code, sortie }));
  });
}

describe("mise à jour du serveur", { timeout: 30_000 }, () => {
  it("succès : sauvegarde, construction, migration, redémarrage, santé, dans cet ordre", async () => {
    const r = await maj();
    expect(r.code, r.sortie).toBe(0);
    expect(tete()).toBe(nouveau);
    expect(lire("running")).toBe(`image-${nouveau}`);
    expect(lire("precedente")).toBe("image-ancienne"); // l'image en marche, pas l'étiquette « local »
    const j = journal();
    const rangs = ["sauvegarde.sh", "tag image-ancienne", " build app", "migrate deploy", "up -d --no-deps app", "builder prune"].map((m) => j.indexOf(m));
    expect(rangs).toEqual([...rangs].sort((a, b) => a - b));
    expect(rangs[0]).toBeGreaterThan(0);
    expect(readFileSync(path.join(gn, "version-en-service"), "utf8").trim()).toBe(nouveau);
    expect(existsSync(path.join(gn, "sauvegardes/secours-etat"))).toBe(false);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("mise à jour réussie");
    expect(messages[0]).toContain("1 migration(s)");
    expect(r.sortie).not.toContain(SANTE);

    // Une seconde demande ne reconstruit rien.
    writeFileSync(path.join(faux, "journal"), "");
    expect((await maj()).code).toBe(0);
    expect(journal()).toBe("");
    expect(messages[1]).toContain("déjà à jour");
  });

  it("le cache de construction est limité à 10 Go, avec l'option que ce Docker connaît", async () => {
    expect((await maj()).code).toBe(0);
    expect(journal()).toContain("builder prune -af --max-used-space 10GB");
    writeFileSync(path.join(faux, "journal"), "");
    rmSync(path.join(gn, "version-en-service"));
    poser("docker-ancien");
    const r = await maj();
    expect(r.code, r.sortie).toBe(0);
    expect(journal()).toContain("builder prune -af --keep-storage 10GB");
    expect(r.sortie).not.toContain("non limité");
  });

  const rienNaChange = () => {
    expect(tete()).toBe(ancien);
    expect(lire("running")).toBe("image-ancienne");
    expect(journal()).not.toMatch(/ build app|migrate| up -d|^tag /m);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("Rien n'a changé");
  };

  it("sauvegarde en échec : rien n'est changé", async () => {
    poser("echec-sauvegarde");
    expect((await maj()).code).toBe(1);
    rienNaChange();
  });

  it("GitHub injoignable, fichier modifié à la main, application arrêtée : rien n'est changé", async () => {
    git(depot(), "remote", "set-url", "origin", path.join(gn, "absent"));
    expect((await maj()).code).toBe(1);
    rienNaChange();

    git(depot(), "remote", "set-url", "origin", origine());
    writeFileSync(path.join(depot(), "version"), "modifié");
    messages = [];
    expect((await maj()).code).toBe(1);
    expect(messages[0]).toContain("modifiés à la main");

    git(depot(), "checkout", "-q", "version");
    rmSync(path.join(faux, "running"));
    messages = [];
    expect((await maj()).code).toBe(1);
    expect(messages[0]).toContain("ne tourne pas");
    expect(journal()).not.toContain(" build app");
  });

  it("construction en échec : code et image remis, l'application n'est pas redémarrée", async () => {
    poser("echec-construction");
    expect((await maj()).code).toBe(1);
    expect(tete()).toBe(ancien);
    expect(lire("running")).toBe("image-ancienne");
    expect(lire("local")).toBe("image-ancienne");
    expect(journal()).not.toMatch(/migrate| up -d/);
    expect(messages[0]).toContain("la construction a échoué");
    expect(messages[0]).toContain("en service");
  });

  it("migration en échec : pas de redémarrage, rien n'est résolu ni restauré, avertissement explicite", async () => {
    poser("echec-migration");
    expect((await maj()).code).toBe(1);
    expect(tete()).toBe(ancien);
    expect(lire("local")).toBe("image-ancienne");
    expect(journal()).not.toMatch(/ up -d|resolve|restaurer/);
    expect(messages[0]).toContain("les migrations ont échoué");
    expect(messages[0]).toContain("ne redémarre ni le conteneur ni le serveur");
  });

  it("santé en échec : retour à la version précédente, migration laissée en place", async () => {
    malades = (image) => image === `image-${nouveau}`;
    expect((await maj()).code).toBe(1);
    expect(tete()).toBe(ancien);
    expect(lire("running")).toBe("image-ancienne");
    expect(journal()).toContain("up -d --no-deps --force-recreate app");
    expect(journal().match(/migrate/g)).toHaveLength(1);
    expect(journal()).not.toMatch(/resolve|restaurer|down/);
    expect(messages[0]).toContain("La version précédente");
    expect(messages[0]).toContain("restent appliquées");
    expect(messages[0]).toContain("/sauvegardes/auto-essai.dump");
    expect(existsSync(path.join(gn, "version-en-service"))).toBe(false);
    expect(existsSync(path.join(gn, "sauvegardes/secours-etat"))).toBe(true);
  });

  it("la version précédente ne répond pas non plus : l'alerte dit que le site est peut-être en panne", async () => {
    malades = () => true;
    expect((await maj()).code).toBe(1);
    expect(lire("running")).toBe("image-ancienne");
    expect(messages[0]).toContain("PEUT-ÊTRE EN PANNE");
  });

  it("primary sans HEALTH_CHECK_SECRET : refus avant toute action", async () => {
    writeFileSync(path.join(gn, "app.env"), "GAMENIGHT_RUNTIME_MODE=primary\n");
    expect((await maj()).code).toBe(1);
    rienNaChange();
  });

  it("deux mises à jour en même temps : la seconde ne fait rien", async () => {
    const verrou = spawn("bash", ["-c", `exec 9>"${gn}/maj.lock"; flock 9; echo pris; exec sleep 20`]);
    await new Promise((ok) => verrou.stdout.once("data", ok));
    try {
      expect((await maj()).code).toBe(3);
      expect(journal()).toBe("");
      expect(messages[0]).toContain("déjà en cours");
    } finally {
      verrou.kill();
    }
  });

  it("installation : la copie installée trouve la sonde à côté d'elle et prévient", async () => {
    const lib = path.join(gn, "lib");
    const unites = path.join(gn, "unites");
    const bin = path.join(gn, "bin");
    mkdirSync(unites);
    mkdirSync(bin);
    for (const nom of ["systemctl", "chown"]) {
      writeFileSync(path.join(bin, nom), "#!/bin/sh\n");
      chmodSync(path.join(bin, nom), 0o755);
    }
    const r = spawnSync("bash", [path.join(DEPLOY, "maj/installer.sh")], {
      env: { PATH: `${bin}:${process.env.PATH}`, GN_DIR: gn, GN_LIB: lib, GN_SYSTEMD: unites } as unknown as NodeJS.ProcessEnv,
      encoding: "utf8",
    });
    expect(r.status, r.stderr).toBe(0);
    expect(statSync(path.join(gn, "demandes")).mode & 0o777).toBe(0o700);
    expect(existsSync(path.join(unites, "gamenight-maj.path"))).toBe(true);
    expect((await maj(path.join(lib, "maj.sh"))).code).toBe(0);
    expect(messages[0]).toContain("mise à jour réussie");
  });
});

describe("bouton Telegram", { timeout: 30_000 }, () => {
  const MOI = 1001;
  let processus: ChildProcess | undefined;
  let numero = 0;
  const demande = () => path.join(gn, "demande");

  const lancer = (reglages: Record<string, string> = {}) =>
    spawn("node", [BOUTON], {
      env: {
        PATH: process.env.PATH,
        TELEGRAM_BOT_TOKEN: JETON,
        TELEGRAM_CHAT_ID: "-42",
        TELEGRAM_MAJ_UTILISATEUR: String(MOI),
        TELEGRAM_API_URL: `http://127.0.0.1:${port}`,
        GN_DEMANDE: demande(),
        ...reglages,
      } as unknown as NodeJS.ProcessEnv,
    });
  const envoyer = (nouveaute: Record<string, unknown>) => attendus.push({ update_id: ++numero, ...nouveaute });
  const texte = (text: string, from = MOI, chat = -42) => envoyer({ message: { text, from: { id: from }, chat: { id: chat } } });
  const appui = (data: string, from = MOI, chat = -42) => envoyer({ callback_query: { id: `a${numero}`, data, from: { id: from }, message: { chat: { id: chat } } } });
  const attendre = async (n: number) => {
    for (let i = 0; i < 500 && appels.length < n; i++) await new Promise((ok) => setTimeout(ok, 10));
    expect(appels.length).toBeGreaterThanOrEqual(n);
  };
  const donnee = (i: number) => (appels[i].corps.reply_markup as { inline_keyboard: { callback_data: string }[][] }).inline_keyboard[0][0].callback_data;

  beforeEach(() => {
    processus = lancer();
  });
  afterEach(() => void processus?.kill());

  it("un autre expéditeur, une autre conversation ou un autre texte ne déclenchent rien", async () => {
    texte("/maj", 2002);
    texte("/maj", MOI, -43);
    texte("/maj; reboot");
    texte("mise à jour");
    appui("maj:invente", 2002);
    appui("maj:invente");
    await attendre(2);
    expect(appels.map((a) => [a.methode, a.corps.text])).toEqual([
      ["answerCallbackQuery", "Non autorisé."],
      ["answerCallbackQuery", "Bouton périmé : renvoie /maj."],
    ]);
    expect(existsSync(demande())).toBe(false);
  });

  it("/maj donne un bouton à usage unique, que seule la personne autorisée peut utiliser", async () => {
    texte("/maj");
    await attendre(1);
    appui(donnee(0), 2002);
    await attendre(2);
    expect(existsSync(demande())).toBe(false);
    appui(donnee(0));
    await attendre(4);
    expect(existsSync(demande())).toBe(true);
    rmSync(demande());
    appui(donnee(0));
    await attendre(5);
    expect(appels[4].corps.text).toBe("Bouton périmé : renvoie /maj.");
    expect(existsSync(demande())).toBe(false);
  });

  it("sans identifiant autorisé valide, rien n'écoute", async () => {
    for (const valeur of ["", "abc", "-5", "1001,2002"]) {
      const code = await new Promise((ok) => lancer({ TELEGRAM_MAJ_UTILISATEUR: valeur }).on("close", ok));
      expect(code, valeur).toBe(1);
    }
  });
});
