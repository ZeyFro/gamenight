import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isCommunityPickerEnabled, safeNextPath, safeProtectedReturnPath } from "./community-picker";

/**
 * Multi-communautés, PR5 — sélecteur de serveur, parties pures : le drapeau
 * `COMMUNITY_PICKER_ENABLED` (exactement `true`) et la validation du chemin de
 * retour (`?next=`) pour qu'il ne devienne jamais une redirection ouverte.
 */

describe("isCommunityPickerEnabled", () => {
  it("n'est actif que pour la valeur exacte `true`", () => {
    expect(isCommunityPickerEnabled({ COMMUNITY_PICKER_ENABLED: "true" })).toBe(true);
  });

  it.each([undefined, "", "TRUE", "True", "1", "yes", "false", " true", "true "])(
    "est éteint pour %j",
    (value) => {
      expect(isCommunityPickerEnabled({ COMMUNITY_PICKER_ENABLED: value })).toBe(false);
    }
  );
});

describe("safeNextPath", () => {
  it.each(["/", "/sessions", "/tournois", "/classement?periode=week", "/sessions?tab=historique"])(
    "accepte le chemin interne %s",
    (path) => {
      expect(safeNextPath(path)).toBe(path);
    }
  );

  it.each([
    undefined,
    null,
    "",
    "sessions",
    "//evil.example",
    "///evil.example",
    "https://evil.example",
    "http://evil.example/sessions",
    "javascript:alert(1)",
    "/\\evil.example",
    "/sessions\\..\\x",
    "/ok\nLocation: https://evil.example",
    "/ok\r\nx",
  ])("replie %j sur l'accueil", (value) => {
    expect(safeNextPath(value as string | null | undefined)).toBe("/");
  });

  it("ne renvoie jamais vers /serveurs (boucle de redirection)", () => {
    expect(safeNextPath("/serveurs")).toBe("/");
    expect(safeNextPath("/serveurs?next=%2Fsessions")).toBe("/");
    expect(safeNextPath("/serveurs/")).toBe("/");
  });
});

describe("safeProtectedReturnPath", () => {
  it.each([
    "/sessions/csession123456789012345",
    "/tournois/ctournament12345678901234",
    "/tournois/equipes/ctournament12345678901234",
  ])(
    "conserve une fiche interne de soirée ou tournoi: %s",
    (path) => expect(safeProtectedReturnPath(path)).toBe(path),
  );

  it.each([
    undefined,
    null,
    "https://evil.example/",
    "//evil.example/sessions/csession123456789012345",
    "/sessions",
    "/sessions/new",
    "/tournois/creer",
    "/serveurs?next=%2Fsessions%2Fcsession123456789012345",
  ])("refuse une destination non admissible: %j", (path) => {
    expect(safeProtectedReturnPath(path as string | null | undefined)).toBeNull();
  });
});

describe("porte du sélecteur sur les pages", () => {
  // Une page oubliée rendrait le choix de serveur contournable sans bruit.
  it.each(["src/app/page.tsx", "src/app/sessions/page.tsx", "src/app/tournois/page.tsx", "src/app/classement/page.tsx"])(
    "%s appelle requireCommunityChosen",
    (file) => {
      const source = readFileSync(file, "utf8");
      expect(source).toMatch(/requireCommunityChosen\(/);
      expect(source).toMatch(/from "@\/lib\/community-picker"/);
    }
  );
});

describe("retour aux fiches après OAuth", () => {
  it.each(["src/app/sessions/[id]/page.tsx", "src/app/tournois/[id]/page.tsx", "src/app/tournois/equipes/[id]/page.tsx"])(
    "%s conserve la fiche jusqu'au choix de communauté et revalide l'accès",
    (file) => {
      const source = readFileSync(file, "utf8");
      expect(source).toMatch(/getCurrentUser\(\{ allowCommunitySelection: true \}\)/);
      expect(source).toMatch(/requireCommunityChosen\(user\.id, returnTo\)/);
      expect(source).toMatch(/getSessionAccessRole|canViewSessionPreview|tournamentVisibleWhere|getTeamTournamentView/);
    },
  );
});
