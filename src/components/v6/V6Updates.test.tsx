// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
vi.mock("next/link", () => ({ default: ({ href, onClick, children }: React.ComponentProps<"a">) => <a href={href} onClick={(event) => { onClick?.(event); event.preventDefault(); }}>{children}</a> }));

import type { AppUpdateView } from "@/lib/app-updates";
import type { V6Features } from "./v6-nav";

/** Tout éteint, quels que soient les interrupteurs ajoutés au menu. */
const features = {} as V6Features;

const view = (id: string, publishedAt: string): AppUpdateView => ({ id, publishedAt, day: publishedAt.slice(0, 10), dateLabel: `date ${id}`, title: `Titre ${id}`, intro: "Intro", cards: [{ title: `Carte ${id}`, text: "Texte", href: `/${id}`, icon: "cartes" }] });
const RECENT = view("deux", "2026-12-23T18:00:00.000Z");
const OLDER = view("un", "2026-12-01T18:00:00.000Z");
const KEY = "gn:app-update-seen-at";

/** Modules neufs à chaque test : la mémoire de la page repart de zéro, comme après un rechargement. */
async function app({ updates = [RECENT, OLDER], newcomer = false }: { updates?: AppUpdateView[]; newcomer?: boolean } = {}) {
  vi.resetModules();
  const { V6Updates, V6UpdatesLink } = await import("./V6Updates");
  const { V6More } = await import("./V6More");
  const page = () => <V6Updates updates={updates} newcomer={newcomer}><V6More features={features} appearance={{ mode: "dark", color: "#8b5cf6" }} className="" /><V6UpdatesLink /></V6Updates>;
  const view = render(page());
  return { goTo: (pathname: string) => { nav.pathname = pathname; view.rerender(page()); }, unmount: view.unmount };
}
const wait = () => act(() => { vi.advanceTimersByTime(1000); });
const dialog = () => screen.queryByRole("dialog", { name: "Les nouveautés" });

beforeEach(() => {
  nav.pathname = "/";
  vi.useFakeTimers();
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

describe("ouverture automatique", () => {
  it("s'ouvre une fois, sur la plus récente, avec les précédentes dessous, puis plus jamais", async () => {
    const first = await app();
    expect(dialog()).toBeNull();
    wait();
    expect(dialog()?.textContent).toMatch(/Titre deux.*date deux.*Carte deux.*Titre un.*Carte un/);
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(dialog()).toBeNull();
    expect(localStorage.getItem(KEY)).toBe(RECENT.publishedAt);
    first.goTo("/sessions"); wait();
    expect(dialog()).toBeNull();
    first.unmount();
    await app(); wait();
    expect(dialog()).toBeNull();
  });

  it.each([
    ["le bouton", () => fireEvent.click(screen.getByRole("button", { name: "C’est noté" }))],
    ["Échap", () => fireEvent.keyDown(document.activeElement!, { key: "Escape" })],
    ["le lien d'une carte", () => fireEvent.click(screen.getByRole("link", { name: /Carte deux/ }))],
  ])("fermer par %s la marque vue", async (_name, close) => {
    await app(); wait(); close();
    expect(dialog()).toBeNull();
    expect(localStorage.getItem(KEY)).toBe(RECENT.publishedAt);
  });

  it("ne s'ouvre ni pour un nouveau compte, ni pour une mise à jour déjà vue", async () => {
    const { unmount } = await app({ newcomer: true }); wait();
    expect(dialog()).toBeNull();
    expect(document.querySelector(".v6-dot")).toBeNull();
    unmount();
    localStorage.setItem(KEY, "2026-12-31T00:00:00.000Z");
    await app(); wait();
    expect(dialog()).toBeNull();
  });

  it("attend la page suivante si une fenêtre est ouverte, une saisie en cours ou le compte en préparation", async () => {
    const other = document.createElement("dialog"); other.setAttribute("open", ""); document.body.append(other);
    const { goTo } = await app(); wait();
    expect(dialog()).toBeNull();
    other.remove();
    const field = document.createElement("input"); document.body.append(field); field.focus();
    goTo("/sessions"); wait();
    expect(dialog()).toBeNull();
    field.remove();
    goTo("/bienvenue"); wait();
    expect(dialog()).toBeNull();
    goTo("/profil"); wait();
    expect(dialog()).not.toBeNull();
  });

  it("stockage indisponible : jamais d'ouverture seule, la fenêtre reste dans « Plus » et la pastille s'éteint", async () => {
    const refuse = () => { throw new Error("refusé"); };
    vi.stubGlobal("localStorage", { getItem: refuse, setItem: refuse, removeItem: refuse });
    const { goTo } = await app(); wait(); goTo("/profil"); wait();
    expect(dialog()).toBeNull();
    expect(document.querySelector(".v6-dot")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Nouveautés de l’app" }));
    expect(dialog()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(document.querySelector(".v6-dot")).toBeNull();
  });

  it("fermée dans un autre onglet, elle se ferme ici", async () => {
    await app(); wait();
    act(() => { localStorage.setItem(KEY, RECENT.publishedAt); window.dispatchEvent(new StorageEvent("storage", { key: KEY })); });
    expect(dialog()).toBeNull();
  });
});

it("se rouvre depuis « Plus », rend le focus à ce bouton, et la pastille part une fois lue", async () => {
  await app({ newcomer: false });
  const more = () => screen.getByRole("button", { name: /^Plus/ });
  expect(more().textContent).toContain("Des nouveautés à lire");
  more().focus();
  fireEvent.click(more());
  fireEvent.click(screen.getByRole("button", { name: /Les nouveautés/ }));
  wait();
  expect(dialog()).not.toBeNull();
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
  wait();
  expect(document.activeElement).toBe(more());
  expect(more().textContent).toBe("Plus");
});

it("éteint : ni entrée, ni pastille, ni balise de plus", async () => {
  vi.resetModules();
  const { V6UpdatesLink } = await import("./V6Updates");
  const { V6More } = await import("./V6More");
  expect(renderToStaticMarkup(<V6UpdatesLink />)).toBe("");
  render(<V6More features={features} appearance={{ mode: "dark", color: "#8b5cf6" }} className="" />);
  expect(document.querySelector(".v6-dot")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Plus" }));
  expect(screen.queryByText("Les nouveautés")).toBeNull();
});
