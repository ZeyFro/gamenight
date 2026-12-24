// Le guide du jour J ne doit citer que des fichiers, services et options qui existent.
import { existsSync, readFileSync } from "node:fs";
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
    const majeure = lire("deploy/compose.yaml").match(/postgres:\$\{PG_VERSION:-(\d+)\}/)![1];
    expect(guide).toContain(`PostgreSQL ${majeure}`);
    const sonde = lire("deploy/sonde/gamenight-sonde.service");
    expect(guide).toContain(`--shell /usr/sbin/nologin ${sonde.match(/^User=(.+)$/m)![1]}`);
    expect(guide).toContain(sonde.match(/^ExecStart=\/usr\/bin\/bash (.+)$/m)![1]);
  });
});
