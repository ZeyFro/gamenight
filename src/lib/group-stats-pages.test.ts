import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { membersLabel, reconcileGroupStats } from "@/lib/group-stats-rules";

/**
 * Audit visuel du 23/11/2026 (A08) : « 0 soirée jouée » à côté de « Deadlock · 9 fois », et un nombre de membres qui
 * changeait d'une page à l'autre (Potes 8, classement 9, base 10). Les règles pures sont testées dans
 * `group-stats-rules.test.ts` ; ici on vérifie le BRANCHEMENT des pages, seul endroit où l'incohérence revenait.
 */
describe("(A08) chiffres du groupe cohérents d'une page à l'autre", () => {
  const read = (path: string) => readFileSync(path, "utf8");

  it("le classement compte les membres actifs du serveur, pas seulement les lignes classées", () => {
    const classement = read("src/app/classement/page.tsx");
    expect(classement).toContain("getGroupMemberCounts(");
    expect(classement).toContain("membersLabel(memberCounts.members)");
    expect(classement).not.toMatch(/membersLabel\(entries\.length\)/);
  });

  it("aucune page de tête ne recompte les membres à sa façon", () => {
    for (const path of ["src/app/page.tsx", "src/app/accueil-v2/page.tsx", "src/app/potes/page.tsx", "src/app/classement/page.tsx"]) {
      const page = read(path);
      expect(page, path).not.toMatch(/prisma\.user\.count\(/);
      expect(page, path).not.toMatch(/\.membership\.count\(/);
    }
  });

  it("le total de soirées ne peut plus être plus petit que le jeu le plus joué", () => {
    expect(reconcileGroupStats({ totalSessionsPlayed: 0, mostPlayedCount: 9, activePlayers: 3 }, 9))
      .toMatchObject({ totalSessionsPlayed: 9, sessionsRaisedToGameCount: true });
    expect(membersLabel(9)).toBe("9 membres actifs");
  });
});
