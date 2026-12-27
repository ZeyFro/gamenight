// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OpenedCard } from "@/lib/tcg/booster-service";
import { RARITY_ORDER, rarityLabel } from "@/lib/tcg/rarity-display";
import BoosterOpening, { type BoosterOpeningProps } from "./BoosterOpening";
import { OPENING_TOTAL_MS, SUMMIT_ACT_MS, suspenseMs } from "./timeline";

// Le décor du Sommet (relief calculé) a ses propres tests : ici, seulement QUAND il est préparé et peint.
const summitPaint = vi.hoisted(() => vi.fn());
const summitPrepare = vi.hoisted(() => vi.fn(() => ({ width: 800, height: 600, buildMs: 0, paint: summitPaint })));
vi.mock("./summit", () => ({ summitPainter: summitPrepare }));

const card = (i: number, rarity: OpenedCard["rarity"] = "COMMON"): OpenedCard => ({
  cardId: `id-secret-${i}`, code: `zz-00${i}`, name: `Nom secret ${i}`, rarity, setCode: "zz", game: "Jeu secret", number: i,
  image: `/cartes/zz/secret-${i}.webp`, imageAlt: `Alt secret ${i}`, quote: `Citation secrète ${i}`, exclusive: false, isNew: i === 1,
});
const booster = (best: OpenedCard["rarity"]) => [card(1, best), card(2), card(3), card(4), card(5)];

let clock = 0;
let frames = new Map<number, FrameRequestCallback>();
let reduced = false;
const preloaded: string[] = [];
let listeners = { added: 0, removed: 0 };

/** Fait avancer l'horloge image par image (20 ms par défaut, soit 50 images par seconde). */
function play(ms: number, step = 20) {
  act(() => {
    for (const end = clock + ms; clock < end;) {
      clock += step;
      const due = [...frames.values()];
      frames = new Map();
      for (const frame of due) frame(clock);
    }
  });
}
const dialog = () => screen.getByRole<HTMLDialogElement>("dialog");
const phase = () => dialog().dataset.phase;

beforeEach(() => {
  clock = 0;
  frames = new Map();
  reduced = false;
  preloaded.length = 0;
  let id = 0;
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => { frames.set(++id, frame); return id; });
  vi.stubGlobal("cancelAnimationFrame", (key: number) => frames.delete(key));
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduced && query.includes("reduced-motion"), addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.stubGlobal("Image", class { set src(value: string) { preloaded.push(value); } });
  const context: object = new Proxy({}, { get: (_, key) => (key === "createRadialGradient" ? () => ({ addColorStop: () => undefined }) : () => undefined), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLElement.prototype.animate = vi.fn(() => ({ cancel: vi.fn() })) as never;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  summitPrepare.mockClear();
  summitPaint.mockClear();
});

function show(cards: OpenedCard[], props: Partial<BoosterOpeningProps> = {}) {
  const handlers = { onAgain: vi.fn(), onClose: vi.fn() };
  const view = render(<BoosterOpening cards={cards} boostersLeft={2} torn={false} audio={null} shake pending={false} error={null} {...handlers} {...props} />);
  return { ...handlers, ...view };
}

describe("suspense", () => {
  it.each(RARITY_ORDER.map((rarity, rank) => [rarity, rank] as const))("%s : la durée exacte, et aucune carte avant la révélation", (rarity, rank) => {
    show(booster(rarity));
    play(suspenseMs(rank) - 40);
    expect(phase()).toBe("suspense");
    expect(dialog().outerHTML).not.toMatch(/secret|secrète|<img|webp|--rarity/);
    play(60);
    expect(phase()).toBe("reveal");
    play(OPENING_TOTAL_MS[rank] - clock - 40);
    expect(phase()).toBe("reveal");
    play(60);
    expect(phase()).toBe("ready");
  });

  // Au-delà de 1,9 s, le rythme des étapes suit la durée totale, comme dans la maquette V5.2.
  it.each([["normal", 0], ["stairs", 0.4], ["mirror", 0.8]])("parcours %s : page identique pour les six raretés jusqu'à 1,9 s", (_, random) => {
    vi.spyOn(Math, "random").mockReturnValue(random);
    const pages = RARITY_ORDER.map((rarity) => {
      clock = 0;
      const { unmount } = show(booster(rarity));
      play(1900);
      const html = dialog().outerHTML.replace(/tour[\w-]*?r_[\w]+?_/g, "ID");
      unmount();
      return html;
    });
    expect(new Set(pages).size).toBe(1);
  });

  it("précharge les images en mémoire, sans rien ajouter à la page", () => {
    show(booster("EPIC"));
    expect(preloaded).toHaveLength(5);
    expect(document.querySelectorAll("img, link[rel=preload]")).toHaveLength(0);
  });
});

describe("éventail", () => {
  it("montre les cinq vraies cartes, la meilleure au centre, et annonce le résultat", () => {
    show(booster("LEGENDARY"));
    play(OPENING_TOTAL_MS[3] + 40);
    const cards = screen.getAllByRole("button", { name: /^Carte \d sur 5/ });
    expect(cards).toHaveLength(5);
    expect(cards[2].getAttribute("aria-label")).toBe("Carte 3 sur 5 : Nom secret 1, Légendaire, nouvelle");
    expect(cards[2].getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Nouvelle")).toBeTruthy();
    expect(document.querySelector("[aria-live=polite]")?.textContent).toContain("Nom secret 1, Légendaire");
    expect(document.activeElement?.textContent).toBe("Terminer");
  });

  it("change de carte au clavier, au clic et au balayage", () => {
    show(booster("RARE"));
    fireEvent.click(screen.getByRole("button", { name: /Passer/ }));
    const pressed = () => screen.getAllByRole("button", { name: /^Carte/ }).findIndex((node) => node.getAttribute("aria-pressed") === "true");
    expect(pressed()).toBe(2);
    fireEvent.keyDown(dialog(), { key: "ArrowRight" });
    expect(pressed()).toBe(3);
    fireEvent.keyDown(dialog(), { key: "ArrowLeft" });
    fireEvent.keyDown(dialog(), { key: "ArrowLeft" });
    expect(pressed()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: /^Carte 5/ }));
    expect(pressed()).toBe(4);
    fireEvent.touchStart(dialog(), { touches: [{ clientX: 200 }] });
    fireEvent.touchEnd(dialog(), { changedTouches: [{ clientX: 100 }] });
    expect(pressed()).toBe(0);
  });

  it("propose « Ouvrir un autre » seulement s'il en reste, bloqué pendant l'attente", () => {
    const { rerender, onAgain, onClose } = show(booster("COMMON"));
    fireEvent.click(screen.getByRole("button", { name: /Passer/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir un autre (2)" }));
    expect(onAgain).toHaveBeenCalledOnce();
    const props = { cards: booster("COMMON"), torn: false, audio: null, shake: true, onAgain, onClose };
    rerender(<BoosterOpening {...props} boostersLeft={2} pending error={null} />);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Ouverture…" }).disabled).toBe(true);
    rerender(<BoosterOpening {...props} boostersLeft={0} pending={false} error="Trop d'actions." />);
    expect(screen.queryByRole("button", { name: /Ouvrir un autre/ })).toBeNull();
    expect(screen.getByRole("alert").textContent).toBe("Trop d'actions.");
    fireEvent.click(screen.getByRole("button", { name: "Terminer" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("passer, fermer, quitter", () => {
  it("Échap passe l'animation, puis ferme", () => {
    const { onClose } = show(booster("SUMMIT"));
    play(500);
    fireEvent.keyDown(dialog(), { key: "Escape" });
    expect(phase()).toBe("ready");
    expect(screen.getAllByText(rarityLabel("SUMMIT")).length).toBeGreaterThan(0);
    // Le navigateur double parfois la touche d'un événement `cancel` : il ne doit pas fermer.
    fireEvent(dialog(), new Event("cancel", { cancelable: true }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(dialog(), { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("garde le focus dans le dialogue, dans les deux sens", () => {
    show(booster("RARE"));
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(document.activeElement?.textContent).toContain("Passer");
    fireEvent.click(screen.getByRole("button", { name: /Passer/ }));
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(document.activeElement?.getAttribute("aria-label")).toMatch(/^Carte 1 sur 5/);
    fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey: true });
    expect(document.activeElement?.textContent).toBe("Terminer");
  });

  it("Entrée restée enfoncée ne déclenche pas « Passer »", () => {
    show(booster("EPIC"));
    expect(document.activeElement?.textContent).toContain("Passer");
    expect(fireEvent.keyDown(document.activeElement!, { key: "Enter", repeat: true })).toBe(false);
    expect(fireEvent.keyDown(document.activeElement!, { key: "Enter" })).toBe(true);
  });

  it("réduire les animations : résultat direct, ni image animée, ni secousse, ni son", () => {
    reduced = true;
    const audio = { createDynamicsCompressor: vi.fn(), state: "running" };
    show(booster("MYTHIC"), { audio: audio as never });
    expect(phase()).toBe("ready");
    expect(frames.size).toBe(0);
    expect(HTMLElement.prototype.animate).not.toHaveBeenCalled();
    expect(audio.createDynamicsCompressor).not.toHaveBeenCalled();
  });

  it("les secousses suivent le réglage, et la Commune n'en a pas", () => {
    show(booster("RARE"), { shake: false });
    play(OPENING_TOTAL_MS[1] + 40);
    expect(HTMLElement.prototype.animate).not.toHaveBeenCalled();
    cleanup();
    clock = 0;
    show(booster("RARE"));
    play(OPENING_TOTAL_MS[1] + 40);
    expect(HTMLElement.prototype.animate).toHaveBeenCalledOnce();
  });

  it("quitter la page coupe les images, les écouteurs et rend le défilement", () => {
    listeners = { added: 0, removed: 0 };
    for (const target of [window, document]) {
      const [add, remove] = [target.addEventListener.bind(target), target.removeEventListener.bind(target)];
      vi.spyOn(target, "addEventListener").mockImplementation((type: string, ...rest: unknown[]) => { if (["resize", "visibilitychange"].includes(type)) listeners.added++; (add as (...args: unknown[]) => void)(type, ...rest); });
      vi.spyOn(target, "removeEventListener").mockImplementation((type: string, ...rest: unknown[]) => { if (["resize", "visibilitychange"].includes(type)) listeners.removed++; (remove as (...args: unknown[]) => void)(type, ...rest); });
    }
    const { unmount } = show(booster("SUMMIT"));
    play(400);
    expect(frames.size).toBe(1);
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(frames.size).toBe(0);
    expect(document.body.style.overflow).toBe("");
    expect(listeners.added).toBe(2);
    expect(listeners.removed).toBe(2);
  });
});

describe("spectacle (BOOSTER_SPECTACLE_ENABLED)", () => {
  const rank = RARITY_ORDER.indexOf("SUMMIT");

  it("Sommet : un acte à part, toujours sans carte, puis la révélation", () => {
    show(booster("SUMMIT"), { spectacle: true });
    play(suspenseMs(rank) + 40);
    expect(phase()).toBe("summit");
    expect(dialog().outerHTML).not.toMatch(/secret|secrète|<img|webp/);
    expect(dialog().textContent).toContain("Une carte Sommet arrive.");
    play(SUMMIT_ACT_MS);
    expect(phase()).toBe("reveal");
    play(OPENING_TOTAL_MS[rank] + SUMMIT_ACT_MS - clock - 40);
    expect(phase()).toBe("reveal");
    play(60);
    expect(phase()).toBe("ready");
  });

  it("le relief se prépare à toute rareté (rien ne trahit la carte), la montagne n'est peinte que pour le Sommet", () => {
    show(booster("SUMMIT")).unmount();
    expect(summitPrepare).not.toHaveBeenCalled(); // spectacle éteint : rien
    show(booster("LEGENDARY"), { spectacle: true });
    expect(summitPrepare).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /Passer/ }));
    expect(summitPaint).not.toHaveBeenCalled();
    cleanup();
    show(booster("SUMMIT"), { spectacle: true });
    fireEvent.click(screen.getByRole("button", { name: /Passer/ }));
    expect(summitPaint).toHaveBeenCalled();
  });

  it("l'acte du Sommet se passe d'un clic", () => {
    show(booster("SUMMIT"), { spectacle: true });
    play(suspenseMs(rank) + 40);
    fireEvent.click(screen.getByRole("button", { name: /Passer/ }));
    expect(phase()).toBe("ready");
  });

  it.each(RARITY_ORDER.slice(0, -1).map((rarity, i) => [rarity, i] as const))("%s : aucun acte ajouté, durée inchangée", (rarity, i) => {
    show(booster(rarity), { spectacle: true });
    play(suspenseMs(i) + 40);
    expect(phase()).toBe("reveal");
    play(OPENING_TOTAL_MS[i] - clock + 40);
    expect(phase()).toBe("ready");
  });

  it("interrupteur éteint : le Sommet se révèle comme avant", () => {
    show(booster("SUMMIT"));
    play(suspenseMs(rank) + 40);
    expect(phase()).toBe("reveal");
  });

  it("animation coupée par le joueur : éventail posé tout de suite, sans bouton « Passer »", () => {
    show(booster("SUMMIT"), { spectacle: true, still: true });
    expect(phase()).toBe("ready");
    expect(screen.queryByRole("button", { name: /Passer/ })).toBeNull();
  });
});

describe("Sommet allégé sur appareil lent (automatique)", () => {
  const rank = RARITY_ORDER.indexOf("SUMMIT");
  const slowRelief = () => summitPrepare.mockReturnValueOnce({ width: 800, height: 600, buildMs: 900, paint: summitPaint }).mockReturnValueOnce({ width: 800, height: 600, buildMs: 900, paint: summitPaint });
  /** Cinquième argument de la peinture : version allégée. */
  const painted = () => new Set(summitPaint.mock.calls.map((call) => (call as unknown[])[4]));

  /** Joue jusqu'au milieu de l'acte, images espacées de `step` ms. */
  function toAct(step = 20) {
    play(suspenseMs(rank) + 80, step);
    expect(phase()).toBe("summit");
  }

  it("appareil rapide : version complète, inchangée", () => {
    show(booster("SUMMIT"), { spectacle: true });
    toAct();
    expect(painted()).toEqual(new Set([false]));
    expect(dialog().dataset.lite).toBeUndefined();
  });

  it.each([
    ["relief long à calculer", () => { slowRelief(); return 20; }],
    ["premières images lentes", () => 40],
    ["peu de mémoire", () => { vi.stubGlobal("navigator", { deviceMemory: 2, hardwareConcurrency: 8 }); return 20; }],
    ["économie de données", () => { vi.stubGlobal("navigator", { connection: { saveData: true } }); return 20; }],
  ])("%s : version allégée, même déroulé et mêmes durées", (_, arrange) => {
    const step = arrange();
    show(booster("SUMMIT"), { spectacle: true });
    toAct(step);
    expect(painted()).toEqual(new Set([true]));
    expect(dialog().dataset.lite).toBe("");
    play(SUMMIT_ACT_MS, step);
    expect(phase()).toBe("reveal");
  });

  it("rien ne change avant l'acte, ni pour les autres raretés : la lenteur ne trahit pas la carte", () => {
    for (const rarity of ["COMMON", "LEGENDARY", "SUMMIT"] as const) {
      slowRelief();
      show(booster(rarity), { spectacle: true });
      play(suspenseMs(RARITY_ORDER.indexOf(rarity)) - 80, 40);
      expect(phase()).toBe("suspense");
      expect(dialog().dataset.lite).toBeUndefined();
      expect(summitPaint).not.toHaveBeenCalled();
      if (rarity !== "SUMMIT") {
        play(4000, 40);
        expect(dialog().dataset.lite).toBeUndefined();
      }
      cleanup();
      clock = 0;
      frames = new Map();
    }
  });
});
