// Le guide du jour J ne doit citer que des fichiers, services et options qui existent.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const racine = path.resolve(__dirname, "../..");
const lire = (f: string) => readFileSync(path.join(racine, f), "utf8");
const guide = lire("docs/GUIDE_JOUR_J.md");
const commandes = [...guide.matchAll(/```sh\n([\s\S]*?)```/g)].map((m) => m[1].trim());

describe("guide du jour J", () => {
  it("une seule commande par bloc", () => {
    expect(commandes.length).toBeGreaterThan(30);
    for (const c of commandes) expect(c, c).not.toMatch(/\n|&&/);
  });

  it("chaque étape a au plus une commande, un résultat attendu et quoi faire si ça échoue", () => {
    const etapes = guide.split(/^(?=##+ )/m).filter((b) => /^### \d+\. /.test(b));
    expect(etapes.length).toBeGreaterThan(80);
    for (const etape of etapes) {
      const titre = etape.split("\n")[0];
      expect(etape.match(/^```sh$/gm)?.length ?? 0, titre).toBeLessThanOrEqual(1);
      expect(etape.match(/^\*\*Tu dois voir :\*\*/gm)?.length, titre).toBe(1);
      expect(etape.match(/^\*\*Si ça échoue :\*\* \S/gm)?.length, titre).toBe(1);
    }
  });

  it("les renvois « étape N » désignent l'étape annoncée", () => {
    const titre = (n: string) => guide.match(new RegExp(`^### ${n}\\. (.+)$`, "m"))?.[1];
    const numero = (motif: RegExp) => guide.match(motif)![1];
    expect(titre(numero(/L'étape (\d+) le limite à 10 Go/))).toBe("Limiter le cache de construction");
    expect(titre(numero(/refais l'étape (\d+), puis relance/))).toBe("Arrêter l'application d'essai");
    expect(titre(numero(/La vraie protection reste l'étape (\d+)/))).toBe("Effacer l'adresse de Neon du serveur");
    expect(titre(numero(/Ne relance jamais cette copie après l'étape (\d+)/))).toBe("Passer en mode principal");
  });

  it("les chemins du dépôt cités existent", () => {
    const chemins = [...guide.matchAll(/\/opt\/gn\/depot\/([\w./@-]+[\w])/g)].map((m) => m[1]);
    for (const f of [...chemins, ...[...guide.matchAll(/\/outils\/([\w.-]+\.sh)/g)].map((m) => `deploy/${m[1]}`)]) {
      expect(existsSync(path.join(racine, f)), f).toBe(true);
    }
  });

  it("les services cités sont dans compose.yaml", () => {
    const compose = lire("deploy/compose.yaml");
    for (const c of commandes.filter((c) => c.includes("compose.yaml"))) {
      for (const service of c.split("compose.yaml ")[1].replace(/^(build|stop|up -d|run --rm|logs --tail \d+) /, "").split(" ")) {
        if (!["db", "app", "outils", "tunnel"].includes(service)) break;
        expect(compose).toContain(`\n  ${service}:\n`);
      }
    }
  });

  it("les phrases de confirmation et les routes citées sont les bonnes", () => {
    expect(lire("deploy/copie-base.sh")).toContain('phrase="ECRIRE DANS $CIB_BASE"');
    expect(lire("deploy/essai-restauration.sh")).toContain('"TESTER LA RESTAURATION"');
    for (const route of ["discord/interactions", "discord/webhook-events", "health", "cron/reminders"]) {
      expect(existsSync(path.join(racine, "src/app/api", route, "route.ts")), route).toBe(true);
    }
  });
});

describe("guide du jour J : versions et droits", () => {
  it("annonce la version de PostgreSQL de compose.yaml et installe ce que les services attendent", () => {
    const majeure = lire("deploy/compose.yaml").match(/image: postgres:(\d+)/)![1];
    expect(guide).toContain(`PostgreSQL ${majeure}`);
    const sonde = lire("deploy/sonde/gamenight-sonde.service");
    expect(guide).toContain(`--shell /usr/sbin/nologin ${sonde.match(/^User=(.+)$/m)![1]}`);
    expect(guide).toContain(sonde.match(/^ExecStart=\/usr\/bin\/bash (.+)$/m)![1]);
  });
});

describe("guide du jour J : rien de perdu, rien d'écrasé", () => {
  const rang = (texte: string, motif: string) => {
    const i = texte.indexOf(motif);
    expect(i, motif).toBeGreaterThanOrEqual(0);
    return i;
  };
  const jourJ = guide.slice(rang(guide, "## Partie 3"), rang(guide, "## Vérifications du lendemain"));
  const retourA = guide.slice(rang(guide, "### A."), rang(guide, "### B."));
  const retourB = guide.slice(rang(guide, "### B."), rang(guide, "## Plus tard"));

  it("les étapes sont numérotées sans trou", () => {
    const numeros = [...guide.matchAll(/^### (\d+)\. /gm)].map((m) => Number(m[1]));
    expect(numeros).toEqual(numeros.map((_, i) => i + 1));
  });

  it("l'adresse de Neon est effacée après la vérification de la copie finale, avant toute écriture des membres", () => {
    const effacer = rang(jourJ, "sudo rm /opt/gn/copie.env");
    expect(effacer).toBeGreaterThan(rang(jourJ, "essai-restauration.sh"));
    expect(effacer).toBeLessThan(rang(jourJ, "Passer en mode principal"));
  });

  it("la sauvegarde est essayée à la main avant d'être planifiée, et coupée au retour A", () => {
    expect(rang(jourJ, "systemctl start gamenight-sauvegarde.service")).toBeLessThan(rang(jourJ, "enable --now gamenight-sauvegarde.timer"));
    expect(retourA).toContain("disable --now gamenight-sauvegarde.timer");
    expect(guide).toContain("30 jours");
    expect(lire("deploy/sauvegarde.sh")).toContain("GN_CONSERVATION_JOURS:-30");
  });

  it("retour A : Vercel est réouvert avant que Discord soit remis vers lui", () => {
    expect(rang(retourA, "Réouvrir Vercel")).toBeLessThan(rang(retourA, "Remettre Discord comme avant"));
  });

  it("l'adresse de la page Webhooks est notée pour le retour", () => {
    const etape = jourJ.slice(rang(jourJ, "Ajouter l'adresse de connexion Discord"), rang(jourJ, "Te connecter depuis ton téléphone"));
    expect(etape).toContain("page **Webhooks**");
  });

  it("retour B : la base est sauvegardée après la pause", () => {
    expect(rang(retourB, "essai-restauration.sh --executer")).toBeGreaterThan(rang(retourB, "up -d app"));
  });

  // #1117 : en pleine panne, les commandes exactes pour remettre une sauvegarde.
  it("la restauration : application arrêtée, essai avant écriture, migrations avant de redémarrer", () => {
    const s = guide.slice(rang(guide, "## Remettre une sauvegarde"));
    expect(rang(s, "compose.yaml stop app")).toBeLessThan(rang(s, "restaurer.sh"));
    expect(rang(s, "--fichier=FICHIER_CHOISI\n")).toBeLessThan(rang(s, "--executer --confirmation=\"REMPLACER gamenight\""));
    expect(rang(s, "prisma migrate deploy")).toBeGreaterThan(rang(s, "--executer"));
    expect(rang(s, "up -d app")).toBeGreaterThan(rang(s, "prisma migrate deploy"));
  });

  // #1118 : les notifications en attente existent aussi dans Neon.
  it("la restauration : place libre vérifiée avant d'écrire, et quoi faire sans « REFUS »", () => {
    const partie = guide.split("## Remettre une sauvegarde")[1];
    expect(partie.indexOf("df -h /")).toBeGreaterThan(0);
    expect(partie.indexOf("df -h /")).toBeLessThan(partie.indexOf("--executer"));
    expect(partie).toContain("`ÉCHEC`");
  });

  // #1178 : sur un serveur neuf, /opt/gn n'existe pas encore.
  it("le dossier /opt/gn est créé avant le nom fixe du code", () => {
    const etape = guide.split("### 3. ")[1].split("### 4. ")[0];
    expect(etape).toContain("`sudo mkdir -p /opt/gn`");
  });

  it("retour A : prévient des messages Discord en double, avant de réouvrir Vercel", () => {
    expect(rang(retourA, "deux fois")).toBeLessThan(rang(retourA, "Réouvrir Vercel"));
    const passage = retourA.match(/ont pu partir du serveur \(étape (\d+)\)/)![1];
    expect(guide).toMatch(new RegExp(`^### ${passage}\\. Démarrer l'application$`, "m"));
  });

  it("la bascule automatique : Vercel en pause vérifié avant de l'allumer, panne puis retour essayés", () => {
    const s = guide.slice(rang(guide, "## Plus tard : la bascule automatique"));
    expect(rang(s, "x-gn-lecture-seule: 1")).toBeLessThan(rang(s, "BASCULE_ENABLED` = `true`"));
    expect(rang(s, "compose.yaml stop app")).toBeLessThan(rang(s, "x-gn-secours: vercel"));
    expect(rang(s, "up -d app")).toBeGreaterThan(rang(s, "x-gn-secours: vercel"));
  });

  // #1151 : sans copie de la base du serveur, le secours montrerait les comptes supprimés depuis le jour J.
  it("la copie vers le secours est installée et vérifiée avant de créer le Worker ; coupée avant de rouvrir Vercel", () => {
    const s = guide.slice(rang(guide, "## Plus tard : la bascule automatique"));
    expect(rang(s, "copie-secours.sh --premiere")).toBeLessThan(rang(s, "enable --now gamenight-copie-secours.timer"));
    expect(rang(s, "copie-secours.sh --verifier")).toBeLessThan(rang(s, "Créer le Worker"));
    const retour = guide.slice(rang(guide, "## Retour arrière"));
    expect(rang(retour, "disable --now gamenight-copie-secours.timer")).toBeLessThan(rang(retour, "supprime `READ_ONLY_MODE`"));
  });

  it("le cache de construction est limité après la construction et avant la sauvegarde", () => {
    const maj = guide.slice(rang(guide, "## Plus tard"));
    const limite = rang(maj, "docker builder prune -af --max-used-space 10GB");
    expect(limite).toBeGreaterThan(rang(maj, "compose.yaml build app"));
    expect(limite).toBeLessThan(rang(maj, "essai-restauration.sh"));
    expect(guide).toContain("8 Go de RAM au moins");
  });

  it("les commandes qui créent un fichier de réglages n'en écrasent jamais un", () => {
    expect(commandes.filter((c) => /\binstall\b.*\/opt\/gn\/[\w-]+\.env/.test(c))).toEqual([]);
    const creations = commandes.filter((c) => /^sudo sh -c '.*> \/opt\/gn\/[\w-]+\.env'$/.test(c));
    const dossier = mkdtempSync(path.join(tmpdir(), "gn-guide-"));
    const fichiers = creations.map((c) => c.match(/> \/opt\/gn\/([\w-]+\.env)'$/)![1]);
    expect(fichiers.sort()).toEqual(["app.env", "base.env", "copie.env", "secours.env", "sonde.env", "tunnel.env"]);
    for (const c of creations) {
      const script = c.slice("sudo sh -c '".length, -1).replaceAll("/opt/gn/depot", racine).replaceAll("/opt/gn", dossier);
      const cible = path.join(dossier, c.match(/> \/opt\/gn\/([\w-]+\.env)'$/)![1]);
      expect(spawnSync("sh", ["-c", script]).status, c).toBe(0);
      expect(statSync(cible).mode & 0o777, c).toBe(0o600);
      writeFileSync(cible, "DEJA_REMPLI=1\n");
      expect(spawnSync("sh", ["-c", script]).status, c).not.toBe(0);
      expect(readFileSync(cible, "utf8"), c).toBe("DEJA_REMPLI=1\n");
    }
    rmSync(dossier, { recursive: true, force: true });
  });
});
