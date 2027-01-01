// @vitest-environment node
// Sonde du serveur maison (H05) contre un faux serveur qui joue à la fois l'application et Telegram.
import { spawn } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const SONDE = path.resolve(__dirname, "../../deploy/sonde/sonde.sh");
const JETON = ["123456", "faux-jeton"].join(":");
const SANTE = `faux-${process.pid}`;

let serveur: Server;
let base: string;
let dossier: string;
let sante = 200;
let telegram = 200;
let messages: { chemin: string; salon: string | null; texte: string }[] = [];
let autorisations: (string | undefined)[] = [];
let chemins: string[] = [];
let numero = 0;
let etat: string;

beforeAll(async () => {
  dossier = mkdtempSync(path.join(tmpdir(), "gn-sonde-"));
  writeFileSync(path.join(dossier, "systemctl"), `#!/bin/sh\ncat "${dossier}/echecs" 2>/dev/null\n`);
  chmodSync(path.join(dossier, "systemctl"), 0o755);
  serveur = createServer((req, res) => {
    let corps = "";
    req.on("data", (d) => (corps += d));
    req.on("end", () => {
      if (req.url!.startsWith("/bot")) {
        const champs = new URLSearchParams(corps);
        if (telegram === 200) messages.push({ chemin: req.url!, salon: champs.get("chat_id"), texte: champs.get("text")! });
        return void res.writeHead(telegram).end("{}");
      }
      chemins.push(req.url!);
      autorisations.push(req.headers.authorization);
      res.writeHead(req.url === "/api/health" ? sante : 200).end("{}");
    });
  });
  await new Promise<void>((ok) => serveur.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(serveur.address() as { port: number }).port}`;
});
afterAll(() => {
  serveur.close();
  rmSync(dossier, { recursive: true, force: true });
});
beforeEach(() => {
  sante = telegram = 200;
  messages = [];
  autorisations = [];
  chemins = [];
  etat = path.join(dossier, `etat-${++numero}`);
  writeFileSync(path.join(dossier, "echecs"), "");
});

function sonde(maintenant: number, { args = [] as string[], mode = "primary", reglages = "", sansApp = false } = {}) {
  writeFileSync(path.join(dossier, "sonde-essai"), `TELEGRAM_BOT_TOKEN=${JETON}\nTELEGRAM_CHAT_ID=-42\nTELEGRAM_API_URL=${base}\nSONDE_URL=${base}\nSONDE_DISQUE_MAX=101\n${reglages}`);
  writeFileSync(path.join(dossier, "app-essai"), `HEALTH_CHECK_SECRET=${SANTE}\nGAMENIGHT_RUNTIME_MODE=${mode}\n`);
  return new Promise<{ code: number | null; sortie: string }>((ok) => {
    const p = spawn("bash", [SONDE, ...args], {
      env: {
        PATH: process.env.PATH,
        GN_SONDE_ENV: path.join(dossier, "sonde-essai"),
        GN_ENV: path.join(dossier, sansApp ? "absent" : "app-essai"),
        GN_SONDE_ETAT: etat,
        GN_SYSTEMCTL: path.join(dossier, "systemctl"),
        GN_MAINTENANT: String(maintenant),
      } as unknown as NodeJS.ProcessEnv,
    });
    let sortie = "";
    p.stdout.on("data", (d) => (sortie += d));
    p.stderr.on("data", (d) => (sortie += d));
    p.on("close", (code) => ok({ code, sortie }));
  });
}

const H = 3600;

describe("sonde", { timeout: 30_000 }, () => {
  it("battement extérieur : appelé à chaque passage, refusé hors https, sans bloquer la sonde", async () => {
    await sonde(0, { reglages: `SONDE_PING_URL=${base}/battement\n` });
    expect(chemins).toContain("/battement");
    chemins = [];
    const refus = await sonde(120, { reglages: "SONDE_PING_URL=http://exemple.test/x\n" });
    expect(refus.code).toBe(0);
    expect(refus.sortie).toContain("SONDE_PING_URL refusée");
    expect(chemins).not.toContain("/x");
  });

  it("tout va bien : aucun message", async () => {
    expect((await sonde(0)).code).toBe(0);
    await sonde(120);
    expect(messages).toEqual([]);
    expect(autorisations[0]).toBe(`Bearer ${SANTE}`);
  });

  it("alerte au 2e échec, se tait ensuite, rappelle après 6 h, puis annonce le retour", async () => {
    sante = 503;
    await sonde(1000);
    expect(messages).toHaveLength(0);
    await sonde(1120);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toEqual({ chemin: `/bot${JETON}/sendMessage`, salon: "-42", texte: "GameNight : problème sur le serveur\n- le site ou sa base ne répond pas (santé : HTTP 503)" });
    for (let t = 1240; t < 1240 + 10 * 120; t += 120) await sonde(t);
    expect(messages).toHaveLength(1);
    await sonde(1120 + 6 * H);
    expect(messages[1].texte).toContain("le problème continue");
    sante = 200;
    await sonde(30_000);
    expect(messages).toHaveLength(2);
    await sonde(30_120);
    expect(messages[2].texte).toBe("GameNight : retour à la normale.");
    await sonde(30_240);
    expect(messages).toHaveLength(3);
  });

  // #1174 : une tâche en échec annoncée taisait la panne du site pendant 6 h.
  it("un problème nouveau est annoncé sans attendre le rappel, une seule fois", async () => {
    writeFileSync(path.join(dossier, "echecs"), "gamenight-tache@reminders.service loaded failed failed x\n");
    await sonde(0);
    await sonde(120);
    expect(messages).toHaveLength(1);
    sante = 503;
    await sonde(240);
    expect(messages).toHaveLength(1); // un échec isolé ne dit toujours rien
    await sonde(360);
    expect(messages).toHaveLength(2);
    expect(messages[1].texte).toContain("le site ou sa base ne répond pas");
    await sonde(480);
    await sonde(600);
    expect(messages).toHaveLength(2);
    // Le site revient puis retombe, la tâche toujours en échec : annoncé de nouveau.
    sante = 200;
    await sonde(720);
    await sonde(840);
    expect(messages).toHaveLength(2);
    sante = 503;
    await sonde(960);
    await sonde(1080);
    expect(messages).toHaveLength(3);
  });

  it("un chiffre qui change (disque) ne relance pas d'alerte, et l'ancien fichier d'état est relu", async () => {
    mkdirSync(etat);
    writeFileSync(path.join(etat, "etat"), "1 5 0 100\n");
    await sonde(200, { reglages: "SONDE_DISQUE_MAX=0\n" });
    await sonde(320, { reglages: "SONDE_DISQUE_MAX=0\n" });
    await sonde(440, { reglages: "SONDE_DISQUE_MAX=0\n" });
    expect(messages).toHaveLength(1);
  });

  it("un seul échec isolé ne dit rien", async () => {
    sante = 503;
    await sonde(0);
    sante = 200;
    await sonde(120);
    await sonde(240);
    expect(messages).toEqual([]);
  });

  it("Telegram en panne : rien n'est perdu, l'alerte part au passage suivant", async () => {
    sante = 503;
    telegram = 500;
    await sonde(0);
    const { sortie } = await sonde(120);
    expect(sortie).toContain("envoi Telegram impossible");
    telegram = 200;
    await sonde(240);
    expect(messages).toHaveLength(1);
  });

  it("signale les tâches en échec et le disque plein", async () => {
    writeFileSync(path.join(dossier, "echecs"), "gamenight-tache@reminders.service loaded failed failed x\n");
    await sonde(0, { reglages: "SONDE_DISQUE_MAX=0\n" });
    await sonde(120, { reglages: "SONDE_DISQUE_MAX=0\n" });
    expect(messages[0].texte).toContain("tâches en échec : reminders");
    expect(messages[0].texte).toMatch(/disque rempli à \d+ %/);
  });

  it("signale aussi une sauvegarde de la base en échec", async () => {
    // Le faux systemctl ne la rend que si la sonde la demande, comme le vrai.
    writeFileSync(path.join(dossier, "systemctl"), '#!/bin/sh\ncase "$*" in *gamenight-sauvegarde.service*) echo "gamenight-sauvegarde.service loaded failed failed x";; esac\n');
    try {
      await sonde(0);
      await sonde(120);
      expect(messages[0].texte).toContain("tâches en échec : gamenight-sauvegarde");
    } finally {
      writeFileSync(path.join(dossier, "systemctl"), `#!/bin/sh\ncat "${dossier}/echecs" 2>/dev/null\n`);
    }
  });

  it("systemctl en panne : la sonde continue et le signale", async () => {
    writeFileSync(path.join(dossier, "systemctl"), "#!/bin/sh\nexit 1\n");
    try {
      await sonde(0);
      expect((await sonde(120)).code).toBe(0);
      expect(messages[0].texte).toContain("état des tâches planifiées illisible");
    } finally {
      writeFileSync(path.join(dossier, "systemctl"), `#!/bin/sh\ncat "${dossier}/echecs" 2>/dev/null\n`);
    }
  });

  it("app.env absent : la sonde contrôle quand même la page d'accueil", async () => {
    const { code, sortie } = await sonde(0, { sansApp: true });
    expect(code, sortie).toBe(0);
    expect(sortie).toContain("tout va bien");
  });

  it("en essai isolé, ne lit que la page d'accueil, sans secret", async () => {
    sante = 503;
    expect((await sonde(0, { mode: "isolated" })).sortie).toContain("tout va bien");
    expect(autorisations).toEqual([undefined]);
  });

  it("le jeton et les secrets ne sortent jamais", async () => {
    sante = 503;
    telegram = 401;
    for (const t of [0, 120]) {
      const { sortie } = await sonde(t);
      expect(sortie).not.toContain(JETON);
      expect(sortie).not.toContain(SANTE);
    }
    expect((await sonde(0, { args: ["essai"] })).sortie).not.toContain(JETON);
  });

  it("message d'essai, et refus d'une autre adresse que Telegram", async () => {
    expect((await sonde(0, { args: ["essai"] })).code).toBe(0);
    expect(messages[0].texte).toContain("message d'essai");
    const refus = await sonde(0, { args: ["essai"], reglages: "TELEGRAM_API_URL=https://example.com\n" });
    expect(refus.code).toBe(1);
    expect(messages).toHaveLength(1);
  });
});
