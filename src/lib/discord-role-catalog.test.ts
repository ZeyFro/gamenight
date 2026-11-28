import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ games: vi.fn() }));

vi.mock("@/lib/prisma", () => ({ prisma: { game: { findMany: mocks.games } } }));

import { catalogNameKey, findCatalogGameName } from "./discord-role-catalog";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.games.mockResolvedValue([
    { name: "Hades II" },
    { name: "Pokémon Écarlate" },
    { name: "60 Seconds! Reatomized" },
    { name: "60 Seconds! Reatomized" },
  ]);
});

describe("catalogue de /role creer", () => {
  it("compare sans casse, accents, ponctuation ni espaces multiples", () => {
    expect(catalogNameKey("  Hades   II ")).toBe(catalogNameKey("hades ii"));
    expect(catalogNameKey("Pokemon Ecarlate")).toBe(catalogNameKey("Pokémon Écarlate"));
    expect(catalogNameKey("60 seconds reatomized")).toBe(catalogNameKey("60 Seconds! Reatomized"));
  });

  it("rend le nom exact du catalogue, quel que soit le titre saisi", async () => {
    expect(await findCatalogGameName("hades  ii")).toBe("Hades II");
    expect(await findCatalogGameName("pokemon ecarlate")).toBe("Pokémon Écarlate");
  });

  it("refuse un nom absent du catalogue : aucun rôle inventé", async () => {
    expect(await findCatalogGameName("skibidi")).toBeNull();
    expect(await findCatalogGameName("Nouveau Jeu")).toBeNull();
  });

  it("ne lit rien pour une saisie vide et reste stable sur un titre en double", async () => {
    expect(await findCatalogGameName("   ")).toBeNull();
    expect(mocks.games).not.toHaveBeenCalled();
    expect(await findCatalogGameName("60 Seconds! Reatomized")).toBe("60 Seconds! Reatomized");
  });
});
