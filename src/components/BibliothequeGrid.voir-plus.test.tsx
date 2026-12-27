// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions", () => ({ toggleGameCoop: vi.fn() }));
vi.mock("@/components/EditGameDialog", () => ({ EditGameDialog: () => null }));
vi.mock("@/components/RemoveGameConfirmDialog", () => ({ RemoveGameConfirmDialog: () => null }));

import { BibliothequeGrid } from "./BibliothequeGrid";

const games = Array.from({ length: 75 }, (_, i) => ({ id: `g${i}`, name: i === 74 ? "Zz tout en bas" : `Jeu ${i}`, coverUrl: null, source: "MANUAL", isCoop: false, minPlayers: null, maxPlayers: null }));
const cards = () => screen.getAllByRole("link").map((link) => link.getAttribute("href"));
const more = () => screen.queryByRole("button", { name: /^Voir plus/ });
const search = (value: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
afterEach(() => { cleanup(); window.history.replaceState(null, ""); });

describe("/bibliotheque : 30 jeux puis « Voir plus »", () => {
  it("ajoute 30 jeux à chaque clic, puis retire le bouton et place le focus sur le premier jeu ajouté", () => {
    render(<BibliothequeGrid games={games} />);
    expect(cards()).toHaveLength(30);
    fireEvent.click(more()!);
    expect(cards()).toHaveLength(60);
    fireEvent.click(more()!);
    expect(cards()).toHaveLength(75);
    expect(more()).toBeNull();
    expect(document.activeElement?.getAttribute("href")).toBe("/jeux/g60");
  });

  it("le filtre cherche dans tous les jeux et repart de 30 résultats", () => {
    render(<BibliothequeGrid games={games} />);
    search("tout en bas");
    expect(cards()).toEqual(["/jeux/g74"]);
    expect(more()).toBeNull();
    search("Jeu");
    expect(cards()).toHaveLength(30);
    fireEvent.click(more()!);
    search("");
    expect(cards()).toHaveLength(30);
  });

  it("au retour arrière (même entrée d'historique), garde le filtre et le nombre affiché", () => {
    window.history.replaceState({ __NA: true }, "");
    const first = render(<BibliothequeGrid games={games} />);
    search("Jeu");
    fireEvent.click(more()!);
    first.unmount();
    render(<BibliothequeGrid games={games} />);
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("Jeu");
    expect(cards()).toHaveLength(60);
    // L'état de Next, dans la même entrée, n'est pas écrasé.
    expect(window.history.state.__NA).toBe(true);
  });

  it("une nouvelle visite (nouvelle entrée d'historique) repart de 30, sans filtre", () => {
    const first = render(<BibliothequeGrid games={games} />);
    fireEvent.click(more()!);
    first.unmount();
    window.history.pushState(null, "");
    render(<BibliothequeGrid games={games} />);
    expect(cards()).toHaveLength(30);
  });

  it("pas de bouton à 30 jeux ou moins", () => {
    render(<BibliothequeGrid games={games.slice(0, 30)} />);
    expect(cards()).toHaveLength(30);
    expect(more()).toBeNull();
  });
});
