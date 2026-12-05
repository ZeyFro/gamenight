import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getCurrentUser: vi.fn(), loadView: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/discord-game-roles", () => ({ loadGameRolesView: mocks.loadView }));
vi.mock("./actions", () => ({ saveGameRolesAction: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import GameRolesPage from "./page";

async function html() {
  return renderToStaticMarkup(await GameRolesPage());
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUser.mockResolvedValue({ id: "u1" });
});

describe("/profil/roles", () => {
  it("non connecté : renvoyé à l'accueil", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    await expect(GameRolesPage()).rejects.toThrow("REDIRECT:/");
  });

  it("fonctionnalité éteinte : page lisible, explication, aucune case ni bouton", async () => {
    mocks.loadView.mockResolvedValue({ status: "disabled" });
    const out = await html();
    expect(out).toContain("Mes rôles de jeu");
    expect(out).toContain("pas encore ouvert");
    expect(out).not.toContain("<input");
    expect(out).not.toContain("Enregistrer");
  });

  it("bot indisponible : message explicatif, aucune action", async () => {
    mocks.loadView.mockResolvedValue({ status: "unavailable", message: "Le bot Discord n’est pas configuré pour le moment." });
    const out = await html();
    expect(out).toContain("Impossible de lire tes rôles sur Discord");
    expect(out).toContain("Le bot Discord n’est pas configuré");
    expect(out).not.toContain("<form");
  });

  it("rôles proposés : une case par rôle (cochée si possédé sur Discord), bouton Enregistrer, rendu responsive", async () => {
    mocks.loadView.mockResolvedValue({
      status: "ready",
      usesSeparator: true,
      rows: [
        { id: "111111111111111111", name: "Minecraft", owned: true, assignable: true },
        { id: "222222222222222222", name: "Deadlock", owned: false, assignable: true },
        { id: "333333333333333333", name: "Casino", owned: false, assignable: false },
      ],
    });
    const out = await html();
    expect(out).toContain("Minecraft");
    expect(out.match(/type="checkbox"/g)).toHaveLength(3);
    expect(out.match(/checked=""/g)).toHaveLength(1);
    expect(out).toMatch(/<input type="checkbox"[^>]*name="role" checked="" value="111111111111111111"/);
    expect(out).toContain("Indisponible");
    expect(out).toContain("Enregistrer");
    expect(out).toContain("sm:grid-cols-2");
    expect(out).toContain("break-words");
  });

  it("aucun rôle proposé : message dédié", async () => {
    mocks.loadView.mockResolvedValue({ status: "ready", usesSeparator: true, rows: [] });
    expect(await html()).toContain("Aucun rôle de jeu n’est proposé");
  });
});
