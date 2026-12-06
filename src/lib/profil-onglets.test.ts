import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { PROFIL_ONGLETS, profilHrefForOnglet, profilOngletForPath } from "./profil-onglets";

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "src/app/profil"], { encoding: "utf8" }).split("\n");
const profilRoutes = files
  .filter((file) => /^src\/app\/profil\/[^/]+\/page\.tsx$/.test(file))
  .map((file) => file.replace(/^src\/app/, "").replace(/\/page\.tsx$/, ""));

describe("onglets du profil", () => {
  it("chaque sous-page /profil/* existante appartient à un onglet (aucune route orpheline)", () => {
    for (const route of profilRoutes) expect(profilOngletForPath(route), route).not.toBeNull();
  });

  it("chaque page d'arrivée et chaque sous-page /profil/* listée existe", () => {
    const known = new Set(["/profil", ...profilRoutes]);
    for (const onglet of PROFIL_ONGLETS) {
      expect(known.has(onglet.href), onglet.href).toBe(true);
      for (const page of onglet.sousPages) if (page.href.startsWith("/profil")) expect(known.has(page.href), page.href).toBe(true);
    }
  });

  it("?onglet= : valeur connue → page d'arrivée, sinon null", () => {
    expect(profilHrefForOnglet("defis")).toBe("/profil/defis");
    expect(profilHrefForOnglet("reglages")).toBe("/profil/parametres");
    expect(profilHrefForOnglet("inconnu")).toBeNull();
    expect(profilHrefForOnglet(["defis", "jeux"])).toBeNull();
    expect(profilHrefForOnglet(undefined)).toBeNull();
  });

  it("les adresses hors profil ou avec barre finale se résolvent sans surligner à tort", () => {
    expect(profilOngletForPath("/profil/badges/")).toBe("recompenses");
    expect(profilOngletForPath("/potes")).toBeNull();
  });
});
