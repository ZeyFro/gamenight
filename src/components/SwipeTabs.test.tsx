// @vitest-environment jsdom
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SwipeTabs, isIgnoredSwipeTarget, swipeDirection, useSwipeTabs } from "./SwipeTabs";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(pointer: coarse)",
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
});

type Point = { x: number; y: number };

function touch(type: string, points: Point[], target: Element) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const list = points.map((point, index) => ({ identifier: index + 1, clientX: point.x, clientY: point.y }));
  Object.defineProperty(event, "touches", { value: list });
  Object.defineProperty(event, "changedTouches", { value: list });
  target.dispatchEvent(event);
}

function swipe(target: Element, from: Point, to: Point) {
  touch("touchstart", [from], target);
  touch("touchend", [to], target);
}

describe("swipeDirection", () => {
  it("reconnaît un glissement horizontal court", () => {
    expect(swipeDirection(-120, 10, 200)).toBe(1);
    expect(swipeDirection(120, -10, 200)).toBe(-1);
  });

  it("ignore un geste trop court, trop lent, ou surtout vertical", () => {
    expect(swipeDirection(-40, 0, 200)).toBeNull();
    expect(swipeDirection(-120, 0, 1500)).toBeNull();
    expect(swipeDirection(-70, 90, 200)).toBeNull();
  });
});

describe("isIgnoredSwipeTarget", () => {
  it("laisse passer le contenu ordinaire", () => {
    const content = document.createElement("div");
    expect(isIgnoredSwipeTarget(content)).toBe(false);
  });

  it.each(["input", "textarea", "select", "nav", "header", "footer", "aside", "dialog"])("ignore <%s>", (tag) => {
    const element = document.createElement(tag);
    expect(isIgnoredSwipeTarget(element)).toBe(true);
  });

  it("ignore un élément marqué data-swipe-ignore", () => {
    const element = document.createElement("div");
    element.setAttribute("data-swipe-ignore", "");
    expect(isIgnoredSwipeTarget(element)).toBe(true);
  });

  it("ignore une zone qui défile déjà horizontalement", () => {
    const scroller = document.createElement("div");
    scroller.style.overflowX = "auto";
    Object.defineProperty(scroller, "scrollWidth", { value: 600 });
    Object.defineProperty(scroller, "clientWidth", { value: 300 });
    const child = document.createElement("span");
    scroller.append(child);
    document.body.append(scroller);
    expect(isIgnoredSwipeTarget(child)).toBe(true);
  });

  it.each(["pan-x", "pan-y", "none"])("ignore une zone qui gère déjà le glissement (touch-action: %s)", (touchAction) => {
    const zone = document.createElement("div");
    zone.style.touchAction = touchAction;
    const child = document.createElement("span");
    zone.append(child);
    document.body.append(zone);
    expect(isIgnoredSwipeTarget(child)).toBe(true);
  });
});

function Bar({ hrefs, activeIndex, onClick }: { hrefs: string[]; activeIndex: number; onClick: (href: string) => void }) {
  return (
    <>
      <SwipeTabs bar="test" hrefs={hrefs} activeIndex={activeIndex} />
      <div data-swipe-tabs="test">
        {hrefs.map((href) => (
          <a key={href} href={href} onClick={(event) => { event.preventDefault(); onClick(href); }}>{href}</a>
        ))}
      </div>
      <div data-testid="content">Contenu de la page</div>
    </>
  );
}

function content() {
  return document.querySelector('[data-testid="content"]')!;
}

describe("SwipeTabs : glisser d'un onglet à l'autre", () => {
  it("glisser vers la gauche ouvre l'onglet suivant ; vers la droite, le précédent", () => {
    const clicked = vi.fn();
    const { rerender } = render(<Bar hrefs={["/a", "/b", "/c"]} activeIndex={1} onClick={clicked} />);
    swipe(content(), { x: 300, y: 300 }, { x: 160, y: 305 });
    expect(clicked).toHaveBeenCalledWith("/c");
    clicked.mockClear();
    rerender(<Bar hrefs={["/a", "/b", "/c"]} activeIndex={1} onClick={clicked} />);
    swipe(content(), { x: 80, y: 300 }, { x: 220, y: 295 });
    expect(clicked).toHaveBeenCalledWith("/a");
  });

  it("ne fait rien au premier ou au dernier onglet", () => {
    const clicked = vi.fn();
    const { rerender } = render(<Bar hrefs={["/a", "/b"]} activeIndex={0} onClick={clicked} />);
    swipe(content(), { x: 80, y: 300 }, { x: 220, y: 300 });
    expect(clicked).not.toHaveBeenCalled();
    rerender(<Bar hrefs={["/a", "/b"]} activeIndex={1} onClick={clicked} />);
    swipe(content(), { x: 300, y: 300 }, { x: 160, y: 300 });
    expect(clicked).not.toHaveBeenCalled();
  });

  it("ignore un geste parti du bord de l'écran (retour de l'iPhone)", () => {
    const clicked = vi.fn();
    render(<Bar hrefs={["/a", "/b", "/c"]} activeIndex={1} onClick={clicked} />);
    swipe(content(), { x: 12, y: 300 }, { x: 160, y: 300 });
    swipe(content(), { x: 380, y: 300 }, { x: 230, y: 300 });
    expect(clicked).not.toHaveBeenCalled();
  });

  it("laisse le défilement vertical de la page", () => {
    const clicked = vi.fn();
    render(<Bar hrefs={["/a", "/b", "/c"]} activeIndex={1} onClick={clicked} />);
    swipe(content(), { x: 250, y: 500 }, { x: 230, y: 200 });
    expect(clicked).not.toHaveBeenCalled();
  });

  it("laisse les zones qui défilent déjà sur le côté, les champs et les barres de navigation", () => {
    const clicked = vi.fn();
    render(
      <>
        <Bar hrefs={["/a", "/b", "/c"]} activeIndex={1} onClick={clicked} />
        <div data-testid="scroller" style={{ overflowX: "auto" }}>
          <span data-testid="scroller-child">carte</span>
        </div>
        <input data-testid="field" />
        <nav data-testid="nav"><span data-testid="nav-child">lien</span></nav>
      </>,
    );
    const scroller = document.querySelector('[data-testid="scroller"]')!;
    Object.defineProperty(scroller, "scrollWidth", { value: 900 });
    Object.defineProperty(scroller, "clientWidth", { value: 300 });
    swipe(document.querySelector('[data-testid="scroller-child"]')!, { x: 300, y: 200 }, { x: 120, y: 200 });
    swipe(document.querySelector('[data-testid="field"]')!, { x: 300, y: 200 }, { x: 120, y: 200 });
    swipe(document.querySelector('[data-testid="nav-child"]')!, { x: 300, y: 200 }, { x: 120, y: 200 });
    expect(clicked).not.toHaveBeenCalled();
  });

  it("ne réagit pas à la souris (pointeur non tactile)", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    }));
    const clicked = vi.fn();
    render(<Bar hrefs={["/a", "/b", "/c"]} activeIndex={1} onClick={clicked} />);
    swipe(content(), { x: 300, y: 300 }, { x: 120, y: 300 });
    expect(clicked).not.toHaveBeenCalled();
  });
});

describe("priorité entre deux barres visibles", () => {
  function Hook({ priority, onNext }: { priority: number; onNext: () => void }) {
    useSwipeTabs({ priority, onNext });
    return null;
  }

  it("au dernier petit onglet, la barre du dessus prend le relais", () => {
    const outer = vi.fn();
    const back = vi.fn();
    function Inner() {
      useSwipeTabs({ priority: 2, onPrevious: back });
      return null;
    }
    render(
      <>
        <Hook priority={0} onNext={outer} />
        <Inner />
        <div data-testid="content">Contenu</div>
      </>,
    );
    swipe(content(), { x: 300, y: 300 }, { x: 150, y: 300 });
    expect(outer).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();
  });

  it("la barre la plus proche du contenu gagne", () => {
    const outer = vi.fn();
    const inner = vi.fn();
    render(
      <>
        <Hook priority={0} onNext={outer} />
        <Hook priority={1} onNext={inner} />
        <div data-testid="content">Contenu</div>
      </>,
    );
    swipe(content(), { x: 300, y: 300 }, { x: 150, y: 300 });
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
  });
});
