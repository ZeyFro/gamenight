// S07 — garde de non-régression : les motifs de l'audit d'historique
// reconnaissent les secrets, écartent les valeurs de test, et la sortie ne
// contient JAMAIS la valeur trouvée.
import { describe, expect, it } from "vitest";
import {
  SECRET_PATTERNS,
  dedupeFindings,
  findMatches,
  fingerprint,
  formatFinding,
  summarize,
} from "./audit-secrets-history-lib.mjs";

const DISCORD_TOKEN = "MTAxMjM0NTY3ODkwMTIzNDU2.ABCDEF.abcdefghijklmnopqrstuvwxyz012345";
const PG_URI = "postgresql://gamenight:sup3rS3cret@db.example-host.net:5432/gamenight";
const PG_LOCAL = "postgresql://postgres:test@127.0.0.1:55439/gamenight_test";
const WEBHOOK = "https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwx";

describe("S07 audit des secrets — reconnaissance", () => {
  it("reconnaît un jeton de bot Discord, un webhook, une URL PostgreSQL et un CRON_SECRET", () => {
    const types = (line) => findMatches(line, "src/x.ts").map((m) => m.type);
    expect(types(`const token = "${DISCORD_TOKEN}";`)).toContain("discord-bot-token");
    expect(types(WEBHOOK)).toContain("discord-webhook");
    expect(types(PG_URI)).toContain("postgres-uri");
    expect(types('CRON_SECRET="abcdefghijklmno12345"')).toContain("cron-secret");
    expect(types("api_key: 'abcdefghijklmnop'")).toContain("assigned-secret");
    expect(types("const k = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'")).toContain("github-token");
    expect(types("const a = 'AKIAABCDEFGHIJKLMNOP'")).toContain("aws-access-key");
    expect(types("s = 'sk-abcdefghijklmnopqrstuvwx'")).toContain("openai-key");
    expect(types("-----BEGIN RSA PRIVATE KEY-----")).toContain("private-key");
  });

  it("ignore les valeurs de test et les variables d'environnement", () => {
    expect(findMatches("const url = \"postgresql://postgres:test@127.0.0.1:55439/gamenight_test\";")).toEqual([]);
    expect(findMatches('CRON_SECRET="${process.env.CRON_SECRET}"')).toEqual([]);
    expect(findMatches("password: 'motdepasse-exemple'")).toEqual([]);
    expect(findMatches(`const token = "${DISCORD_TOKEN}"`, "src/x.ts").map((m) => m.type)).toContain("discord-bot-token");
    expect(findMatches("password: 'example-value'")).toEqual([]);
  });

  it("classe une URL PostgreSQL locale en gravité basse, distante en haute, et ignore la base jetable", () => {
    const local = findMatches("postgresql://postgres:localpass@127.0.0.1:55439/gamenight_test");
    expect(local.find((m) => m.type === "postgres-uri")?.severity).toBe("low");
    const remote = findMatches(PG_URI).find((m) => m.type === "postgres-uri");
    expect(remote.severity).toBe("high");
    // Base jetable de test (mot de passe « test ») : fixture connue, pas un constat.
    expect(findMatches(PG_LOCAL)).toEqual([]);
  });

  it("la sortie ne contient jamais la valeur, ni un extrait de la valeur", () => {
    const secret = "sup3rS3cret";
    for (const match of findMatches(PG_URI, "src/db.ts")) {
      const line = formatFinding({ ...match, sha: "a".repeat(40), shortSha: "aaaaaaaa", date: "2026-01-01" });
      expect(line).not.toContain(secret);
      expect(line).not.toContain("gamenight:sup3r");
      expect(line).toContain("src/db.ts");
      expect(line).toContain("postgres-uri");
    }
  });

  it("l'empreinte est stable et non réversible (8 hexadécimaux)", () => {
    expect(fingerprint("abc")).toBe(fingerprint("abc"));
    expect(fingerprint("abc")).toMatch(/^[0-9a-f]{8}$/);
    expect(fingerprint("abc")).not.toBe(fingerprint("abd"));
  });

  it("dédoublonne et compte sans exposer de valeur", () => {
    const findings = [
      { ...findMatches(PG_URI)[0], sha: "1".repeat(40), date: "2026-01-01" },
      { ...findMatches(PG_URI)[0], sha: "1".repeat(40), date: "2026-01-01" },
      { ...findMatches(`token ${DISCORD_TOKEN}`)[0], sha: "2".repeat(40), date: "2026-02-01" },
    ];
    const unique = dedupeFindings(findings);
    expect(unique.length).toBe(2);
    expect(unique[0].date).toBe("2026-02-01");
    const summary = summarize(unique);
    expect(summary.total).toBe(2);
    expect(JSON.stringify(summary)).not.toContain("sup3rS3cret");
  });

  it("chaque motif est global et documenté (type + gravité)", () => {
    for (const pattern of SECRET_PATTERNS) {
      expect(pattern.regex.global).toBe(true);
      expect(pattern.type).toMatch(/^[a-z-]+$/);
      expect(["high", "medium", "low"]).toContain(pattern.severity);
    }
  });
});
