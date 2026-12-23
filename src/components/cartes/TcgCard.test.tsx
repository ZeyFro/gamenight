// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { CardView } from "@/lib/tcg/card-view";
import { RARITY_ORDER, rarityLabel } from "@/lib/tcg/rarity-display";
import { BoosterPackArt } from "./TowerArt";
import { TcgCard } from "./TcgCard";

afterEach(cleanup);

const card: CardView = {
  cardId: "c1", code: "zz-001", name: "Le Gardien", rarity: "EPIC", setCode: "zz", game: "Jeu fictif", number: 12,
  image: "/cartes/zz/zz-001.webp", imageAlt: "Un gardien devant sa porte", quote: "Nul ne passe.", exclusive: false,
};

describe("TcgCard", () => {
  it("montre image, nom, rareté, numéro, jeu et citation", () => {
    const { container } = render(<TcgCard card={card} />);
    expect(screen.getByRole("img", { name: "Un gardien devant sa porte" }).getAttribute("src")).toBe("/cartes/zz/zz-001.webp");
    for (const text of ["Le Gardien", "Épique", "Jeu fictif", "12", "Nul ne passe."]) expect(container.textContent).toContain(text);
  });

  it.each(RARITY_ORDER)("écrit la rareté %s, jamais seulement une couleur", (rarity) => {
    render(<TcgCard card={{ ...card, rarity }} />);
    expect(screen.getByText(rarityLabel(rarity))).toBeTruthy();
  });

  it("sans image, numéro, jeu ni citation : visuel neutre, aucune valeur « null »", () => {
    const { container } = render(<TcgCard card={{ ...card, image: null, number: null, game: null, quote: null }} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("svg[aria-hidden=true]")).toBeTruthy();
    expect(container.textContent).toBe("ÉpiqueLe Gardien");
  });

  it("affiche le badge « Nouvelle », la quantité et « Exclusive » seulement sur demande", () => {
    const { container, rerender } = render(<TcgCard card={card} />);
    expect(container.textContent).not.toMatch(/Nouvelle|exemplaire|Exclusive/);
    rerender(<TcgCard card={{ ...card, exclusive: true }} isNew quantity={3} />);
    expect(container.textContent).toContain("Nouvelle");
    expect(container.textContent).toContain("3 exemplaires");
    expect(container.textContent).toContain("Épique · Exclusive");
  });

  it("de dos, ne dit rien de la carte", () => {
    const { container } = render(<TcgCard side="back" />);
    expect(container.textContent).toBe("Carte face cachée");
    expect(container.querySelector("[style]")).toBeNull();
  });

  it("garde des identifiants SVG uniques quand la gravure est répétée", () => {
    const { container } = render(<><TcgCard side="back" /><TcgCard side="back" /><BoosterPackArt /><BoosterPackArt /><TcgCard card={{ ...card, image: null }} /></>);
    const ids = [...container.querySelectorAll("[id]")].map((node) => node.id);
    expect(ids.length).toBeGreaterThan(8);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("n'utilise que des éléments en ligne, pour rester valide dans un bouton", () => {
    const { container } = render(<TcgCard card={card} isNew quantity={2} />);
    expect(container.querySelector("div,p,h1,h2,h3,button,a")).toBeNull();
  });
});
