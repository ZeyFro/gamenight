import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("./parametres-view", () => ({
  ParametresView: () => null,
  JEUX_PARAM_KEYS: ["steam", "count", "family", "new", "gouts", "materiel", "habitudes", "identifiants", "connexions", "niveaux", "q", "style"],
}));
import ProfilParametresPage from "./page";

describe("/profil/parametres : anciennes adresses de retour", () => {
  it("un retour Steam, goûts ou style est redirigé vers l'onglet Jeux et rôles, requête conservée", async () => {
    await expect(ProfilParametresPage({ searchParams: Promise.resolve({ steam: "importe", count: "12" }) })).rejects.toThrow("REDIRECT:/profil/jeux?steam=importe&count=12");
    await expect(ProfilParametresPage({ searchParams: Promise.resolve({ style: "ok" }) })).rejects.toThrow("REDIRECT:/profil/jeux?style=ok");
  });

  it("un retour de notifications ou de bannière reste dans Réglages", async () => {
    await expect(ProfilParametresPage({ searchParams: Promise.resolve({ notifications: "ok" }) })).resolves.toBeTruthy();
    await expect(ProfilParametresPage({ searchParams: Promise.resolve({ upload: "ok" }) })).resolves.toBeTruthy();
    await expect(ProfilParametresPage({ searchParams: Promise.resolve({}) })).resolves.toBeTruthy();
  });
});
