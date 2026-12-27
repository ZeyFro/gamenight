// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isCardRarityFxActive } from "@/lib/tcg/config";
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

describe("effet par rareté (T02, CARD_RARITY_FX_ENABLED)", () => {
  it("chaque carte porte sa rareté, que la CSS habille", () => {
    for (const rarity of RARITY_ORDER) {
      const { container } = render(<TcgCard card={{ ...card, rarity }} />);
      expect(container.querySelector(`[data-rarity="${rarity}"]`)).not.toBeNull();
      cleanup();
    }
    const css = readFileSync("src/components/cartes/TcgCard.module.css", "utf8");
    for (const rarity of RARITY_ORDER.filter((r) => r !== "SUMMIT")) expect(css).toContain(`[data-rarity="${rarity}"]`);
  });

  it("sur une carte imprimée, les effets s'arrêtent au dessin : les calques sont masqués par le dessin (#1234)", () => {
    const { container } = render(<TcgCard card={card} />);
    const inner = container.querySelector<HTMLElement>("[data-rarity] > span")!;
    expect(inner.style.getPropertyValue("--card-art")).toBe(`url("${card.image}")`);
    const css = readFileSync("src/components/cartes/TcgCard.module.css", "utf8");
    expect(css).toMatch(/\.printed\.holo::before, [^{]*\.printed::before, [^{]*\.printed::after[^{]*\{[^}]*mask: var\(--card-art\) center \/ 100% 100% no-repeat;/);
    // Jamais sur la carte elle-même : une image absente cacherait tout, texte de remplacement compris.
    expect(css).not.toMatch(/\.printed \{[^}]*mask/);
  });

  it("tout ce qui se déplace bouge dans un parent fixe, seul masqué (#1234)", () => {
    for (const rarity of RARITY_ORDER) {
      const { container } = render(<TcgCard card={{ ...card, rarity }} />);
      expect(container.querySelector("[data-motion]") !== null).toBe(["RARE", "LEGENDARY", "MYTHIC"].includes(rarity));
      cleanup();
    }
    const css = readFileSync("src/components/cartes/TcgCard.module.css", "utf8");
    expect(css).toMatch(/\.printed \.motion \{[^}]*mask: var\(--card-art\)/);
    // Un masque posé sur le calque qui se déplace se déplacerait avec lui : reflets et braises ne sont que sur `.motion::after`.
    const moving = [...css.matchAll(/([^{}]+)\{[^{}]*animation: fx-(?:sweep|embers)[^{}]*\}/g)].map((m) => m[1]!.trim().split("\n").pop());
    expect(moving).toHaveLength(3);
    for (const selector of moving) expect(selector).toMatch(/\.motion::after$/);
    expect(css).not.toMatch(/\.motion::after \{[^}]*mask/);
  });

  it("n'anime que transform et opacity : aucune carte repeinte à chaque image (#1168)", () => {
    const css = readFileSync("src/components/cartes/TcgCard.module.css", "utf8");
    const frames = [...css.matchAll(/@keyframes (fx-[a-z]+) \{((?:[^{}]*\{[^{}]*\})+) \}/g)];
    expect(frames.map(([, name]) => name)).toEqual(["fx-sweep", "fx-breathe", "fx-embers"]);
    for (const [, name, body] of frames) {
      for (const [, property] of body.matchAll(/[{;]\s*([a-z-]+)\s*:/g)) expect(["transform", "opacity"], name).toContain(property);
    }
  });

  it("éteint par défaut, et jamais sans les cartes", () => {
    expect(isCardRarityFxActive({})).toBe(false);
    vi.stubEnv("TCG_ENABLED", "");
    expect(isCardRarityFxActive({ CARD_RARITY_FX_ENABLED: "true" })).toBe(false);
    vi.stubEnv("TCG_ENABLED", "true");
    expect(isCardRarityFxActive({ CARD_RARITY_FX_ENABLED: "true" })).toBe(true);
    vi.unstubAllEnvs();
  });
});
