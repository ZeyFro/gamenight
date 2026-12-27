// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const { pathname } = vi.hoisted(() => ({ pathname: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: pathname }));
vi.mock("@/components/ProfilTabs", () => ({ ProfilTabs: () => null }));
import { V6ProfilFrame } from "./V6ProfilFrame";

afterEach(cleanup);

const frame = () => render(<V6ProfilFrame name="Alice" rank={{ name: "Argent", colorClass: "" }} showAccount>contenu</V6ProfilFrame>);

it.each([
  ["/profil/badges", "Mes badges"],
  ["/profil/parametres", "Réglages"],
  ["/profil/saisons", "Mes saisons"],
  ["/profil/historique", "Mon historique"],
  ["/profil/compte", "Mon compte et mes données"],
  ["/profil/jeux", "Jeux et rôles"],
  ["/profil/roles", "Mes rôles de jeu"],
  ["/profil/tierlist", "Mon classement de jeux"],
  ["/profil/superlatifs", "Mes récompenses"],
  ["/profil/defis", "Mes défis"],
  ["/profil/lore", "Lore du groupe"],
  ["/profil/lore/devine-jeu", "Devine le jeu"],
  ["/profil/lore/sondages", "Sondages éclair"],
])("%s a un seul titre principal", (path, title) => {
  pathname.mockReturnValue(path);
  frame();
  expect(screen.getAllByRole("heading", { level: 1 }).map((heading) => heading.textContent)).toEqual([title]);
});

it("un écran complet garde son propre titre, sans second h1", () => {
  pathname.mockReturnValue("/profil");
  frame();
  expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
});
