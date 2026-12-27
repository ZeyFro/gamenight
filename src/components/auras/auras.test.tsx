// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AURAS, auraColor, isAuraId } from "@/lib/auras";
import { contrastRatio } from "@/lib/profile-cosmetics";
import { AuraLayer } from "./AuraLayer";
import { AuraPortrait, initialsOf } from "./AuraPortrait";

afterEach(cleanup);
const css = readFileSync("src/components/auras/auras.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

describe("AuraLayer", () => {
  it("un dessin décoratif et unique par aura, sans valeur invalide", () => {
    const drawings = AURAS.map(({ id }) => {
      const { container, unmount } = render(<AuraLayer id={id} />);
      const svg = container.querySelector("svg")!;
      expect(svg.getAttribute("aria-hidden"), id).toBe("true");
      expect(svg.innerHTML, id).not.toMatch(/NaN|undefined|Infinity/);
      const shape = svg.innerHTML.replace(/#[0-9a-f]{3,6}/gi, "").replace(/aura[A-Za-z0-9_]+-/g, "");
      unmount();
      return shape;
    });
    expect(new Set(drawings).size).toBe(AURAS.length); // des formes différentes, pas seulement des couleurs
  });

  it.each([null, undefined, "", "frame-champion", "aura-inconnue"])("%s : ne rend rien", (id) => {
    expect(render(<AuraLayer id={id} />).container.innerHTML).toBe("");
    expect(isAuraId(id)).toBe(false);
    expect(auraColor(id)).toBeNull();
  });

  it("chaque animation utilisée existe ; seuls transform et opacity bougent ; les quatre coupures sont là", () => {
    const { container } = render(<>{AURAS.map(({ id }) => <AuraLayer key={id} id={id} />)}</>);
    const used = new Set([...container.querySelectorAll("g[class]")].map((g) => g.getAttribute("class")!));
    for (const name of used) expect(css, name).toContain(`.aura-layer .${name} {`);
    const frames = [...css.matchAll(/@keyframes [\w-]+ \{(.*)\}$/gm)].map((match) => match[1]);
    expect(frames.length).toBeGreaterThanOrEqual(11);
    for (const frame of frames) for (const [, prop] of frame.matchAll(/([a-z-]+):/g)) expect(["transform", "opacity"]).toContain(prop);
    expect(css).not.toMatch(/filter|blur|url\(/);
    for (const cut of [".aura-still g", '[data-ambient-motion="off"] .aura-layer g', '[data-pc-effects="off"] .aura-layer g', "prefers-reduced-motion: reduce"]) expect(css).toContain(cut);
    expect(render(<AuraLayer id="aura-aube" still />).container.querySelector(".aura-still")).toBeTruthy();
  });

  it("le cercle d'XP reste visible (≥ 3:1) sur sa piste sombre pour chaque couleur", () => {
    for (const { id, color } of AURAS) expect(contrastRatio(color, "#141623"), id).toBeGreaterThanOrEqual(3);
  });
});

describe("AuraPortrait", () => {
  it("aura avant la photo, nom accessible, initiales, cercle de la couleur de l'aura", () => {
    const { container } = render(<AuraPortrait src={null} name="Léa Martin" size={50} auraId="aura-maree" xpProgress={0.48} />);
    const root = screen.getByRole("img", { name: "Léa Martin" });
    expect(root.style.width).toBe("100px");
    const [first, photo, ring] = [...container.querySelector(".aura-portrait-stage")!.children];
    expect(first.getAttribute("data-aura")).toBe("aura-maree");
    expect(photo.textContent).toBe("LM");
    expect(ring.getAttribute("data-xp-percent")).toBe("48");
  });

  it("sans aura : cercle en var(--accent), boîte resserrée, place gardée sur demande ; sans XP : pas de cercle", () => {
    const { container, rerender } = render(<AuraPortrait src={null} name="Zed" size={50} xpProgress={0.5} />);
    expect(container.innerHTML).toContain("var(--accent)");
    expect(screen.getByRole("img").style.width).toBe("60px");
    rerender(<AuraPortrait src={null} name="Zed" size={50} xpProgress={0.5} reserveAura />);
    expect(screen.getByRole("img").style.width).toBe("100px");
    rerender(<AuraPortrait src={null} name="Zed" size={50} decorative />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector(".aura-xp-ring")).toBeNull();
  });

  it.each([[-1, "0"], [Number.NaN, "0"], [7, "100"]])("avancement %s borné", (value, expected) => {
    const { container } = render(<AuraPortrait src={null} name="Zed" xpProgress={value} />);
    expect(container.querySelector(".aura-xp-ring")!.getAttribute("data-xp-percent")).toBe(expected);
  });

  it.each([["!!ZeyFro", "ZE"], ["jean paul", "JP"], ["", "?"], ["★", "★"]])("initiales de « %s »", (name, expected) => expect(initialsOf(name)).toBe(expected));
});
