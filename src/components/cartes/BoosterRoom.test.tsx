// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoosterScreen } from "@/lib/tcg/screen-reads";

const mocks = vi.hoisted(() => ({ open: vi.fn(), buy: vi.fn(), refresh: vi.fn(), order: [] as string[] }));
vi.mock("@/app/cartes/actions", () => ({ openBoosterAction: mocks.open, buyBoosterAction: mocks.buy }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("./opening/BoosterOpening", () => ({
  default: ({ cards, boostersLeft, torn, audio, pending, error, onAgain, onClose }: Record<string, never>) => (
    <div role="dialog" data-torn={String(torn)} data-audio={String(Boolean(audio))} data-cards={(cards as unknown[]).length}>
      <button onClick={onAgain} disabled={pending}>Encore ({boostersLeft})</button>
      <button onClick={onClose}>Fermer</button>
      <p>{error}</p>
    </div>
  ),
}));
import { BoosterRoom } from "./BoosterRoom";

const screenData: BoosterScreen = {
  boosters: 3, cardsAvailable: true, xpBalance: 1240, price: 150, cardsPerBooster: 5, purchasedToday: 1, dailyPurchaseCap: 3, purchasesLeftToday: 2, freeBoosterToday: "not_yet",
  resetsAt: new Date("2026-12-22T23:00:00Z"), buyBlocker: null, openBlocker: null,
  odds: [{ rarity: "COMMON", perMille: 697, percent: 69.7 }, { rarity: "SUMMIT", perMille: 1, percent: 0.1 }],
};
const opened = { ok: true, boostersLeft: 2, cards: [{ cardId: "c1", rarity: "COMMON" }] };
let onAudio: (() => void) | null = null;
const audioContexts: { close: ReturnType<typeof vi.fn>; state: string }[] = [];

const room = (data: Partial<BoosterScreen> = {}) => render(<BoosterRoom screen={{ ...screenData, ...data } as BoosterScreen} renderedAt={new Date("2026-12-22T16:00:00Z")} soundEnabled />);
const openButton = () => screen.getByRole<HTMLButtonElement>("button", { name: /Ouvrir un booster|Ouverture…/ });
const pack = () => screen.getByRole<HTMLButtonElement>("button", { name: "Déchirer le sachet" });
function tear(node = pack()) {
  vi.spyOn(node, "getBoundingClientRect").mockReturnValue({ width: 200 } as DOMRect);
  const at = (clientX: number) => ({ pointerId: 1, isPrimary: true, button: 0, clientX, clientY: 50 });
  fireEvent.pointerDown(node, at(10));
  fireEvent.pointerMove(node, at(120));
  fireEvent.pointerUp(node, at(120));
}

beforeEach(() => {
  localStorage.clear();
  mocks.order.length = 0;
  audioContexts.length = 0;
  mocks.open.mockReset().mockImplementation(async () => { mocks.order.push("serveur"); return opened; });
  mocks.buy.mockReset().mockResolvedValue({ ok: true, boosters: 4, xpBalance: 1090 });
  mocks.refresh.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  // jsdom n'a pas PointerEvent : les champs utiles sont recopiés.
  vi.stubGlobal("PointerEvent", class extends MouseEvent {
    pointerId: number; isPrimary: boolean;
    constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerId = init.pointerId ?? 0; this.isPrimary = init.isPrimary ?? false; }
  });
  vi.stubGlobal("AudioContext", class {
    state = "running";
    resume = vi.fn(async () => undefined);
    close = vi.fn(async () => { this.state = "closed"; });
    constructor() { mocks.order.push("son"); audioContexts.push(this); onAudio?.(); }
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ouverture : un seul booster par geste", () => {
  it.each<[string, () => void]>([
    ["double clic sur le bouton", () => { openButton().click(); openButton().click(); }],
    ["clic puis déchirure", () => { openButton().click(); tear(); }],
    ["déchirure puis clic sur le sachet", () => { const node = pack(); tear(node); node.click(); }],
    ["bouton et sachet en même temps", () => { const node = pack(); openButton().click(); node.click(); }],
    ["Entrée répétée", () => { for (let i = 0; i < 6; i += 1) openButton().click(); }],
  ])("%s", async (_, gesture) => {
    room();
    act(gesture);
    await screen.findByRole("dialog");
    expect(mocks.open).toHaveBeenCalledTimes(1);
  });

  it.each<[string, () => void]>([
    ["un clic sur le sachet", () => pack().click()],
    ["une déchirure", () => tear()],
  ])("%s, AVANT le nouveau rendu (bouton encore actif) : ignoré par le verrou", async (_, second) => {
    room();
    // Le contexte audio est créé au tout début de l'ouverture, avant que React n'ait désactivé quoi que ce soit.
    let stillEnabled = false;
    onAudio = () => { onAudio = null; stillEnabled = !openButton().disabled; second(); };
    act(() => openButton().click());
    await screen.findByRole("dialog");
    expect(stillEnabled).toBe(true);
    expect(mocks.open).toHaveBeenCalledTimes(1);
  });

  it("l'animation n'existe qu'après la réponse du serveur ; le son est créé dans le geste, avant l'attente", async () => {
    let answer: (value: unknown) => void = () => undefined;
    mocks.open.mockImplementation(() => { mocks.order.push("serveur"); return new Promise((resolve) => { answer = resolve; }); });
    room();
    fireEvent.click(openButton());
    expect(mocks.order).toEqual(["son"]);
    await waitFor(() => expect(mocks.open).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(openButton().disabled).toBe(true);
    expect(openButton().textContent).toContain("Ouverture…");
    await act(async () => answer(opened));
    expect((await screen.findByRole("dialog")).dataset).toMatchObject({ cards: "1", audio: "true", torn: "false" });
  });

  it("déchirer au doigt ouvre ; un petit glissé non, et ne compte pas comme un clic", async () => {
    room();
    const node = pack();
    vi.spyOn(node, "getBoundingClientRect").mockReturnValue({ width: 200 } as DOMRect);
    const at = (clientX: number) => ({ pointerId: 1, isPrimary: true, button: 0, clientX, clientY: 50 });
    fireEvent.pointerDown(node, at(10));
    fireEvent.pointerMove(node, at(45));
    fireEvent.pointerUp(node, at(45));
    fireEvent.click(node);
    expect(mocks.open).not.toHaveBeenCalled();
    tear(node);
    expect((await screen.findByRole("dialog")).dataset.torn).toBe("true");
  });

  it("refus : phrase du serveur, pas d'animation, son fermé, nouvel essai possible", async () => {
    mocks.open.mockResolvedValueOnce({ ok: false, reason: "refused", error: "Tu n'as aucun booster à ouvrir." });
    room();
    fireEvent.click(openButton());
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Tu n'as aucun booster à ouvrir."));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(audioContexts[0].close).toHaveBeenCalled();
    fireEvent.click(openButton());
    await screen.findByRole("dialog");
    expect(mocks.open).toHaveBeenCalledTimes(2);
  });

  it("réponse perdue : le dit, et relit le stock", async () => {
    mocks.open.mockRejectedValueOnce(new Error("réseau"));
    room();
    fireEvent.click(openButton());
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("La réponse n'est pas arrivée"));
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("« Ouvrir un autre » : double clic = un seul booster de plus ; fermer coupe le son et rend le focus", async () => {
    room();
    fireEvent.click(openButton());
    await screen.findByRole("dialog");
    act(() => { const again = screen.getByRole("button", { name: /Encore/ }); again.click(); again.click(); });
    await waitFor(() => expect(mocks.open).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(audioContexts[0].close).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(audioContexts[1].close).toHaveBeenCalled();
    expect(document.activeElement).toBe(openButton());
    expect(mocks.open).toHaveBeenCalledTimes(2);
  });

  it("un rafraîchissement du serveur ne démonte pas l'animation ; quitter la page coupe le son", async () => {
    const { rerender, unmount } = room();
    fireEvent.click(openButton());
    const dialog = await screen.findByRole("dialog");
    rerender(<BoosterRoom screen={{ ...screenData, boosters: 0, openBlocker: { code: "no_booster", message: "Tu n'as aucun booster à ouvrir." } }} renderedAt={new Date("2026-12-22T16:00:00Z")} soundEnabled />);
    expect(screen.getByRole("dialog")).toBe(dialog);
    unmount();
    expect(audioContexts[0].close).toHaveBeenCalled();
  });

  it("quitter pendant l'attente : aucune animation, son fermé", async () => {
    let answer: (value: unknown) => void = () => undefined;
    mocks.open.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    const { unmount } = room();
    fireEvent.click(openButton());
    await waitFor(() => expect(mocks.open).toHaveBeenCalled());
    unmount();
    await act(async () => answer(opened));
    expect(audioContexts[0].close).toHaveBeenCalled();
  });
});

describe("écran", () => {
  it("montre stock, solde, prix, restants, chances et booster gratuit", () => {
    const { container } = room();
    const text = container.textContent!.replace(/\s/g, " ");
    for (const part of ["3 boosters à ouvrir", "1 240 XP", "150 XP", "2 sur 3", "Commune69,7 %", "Sommet0,1 %", "Booster gratuit du jour : pas encore", "minuit, heure de Paris"]) expect(text).toContain(part);
  });

  it("bloqué : messages du serveur, boutons inactifs", () => {
    room({ boosters: 8, cardsAvailable: false, openBlocker: { code: "no_cards", message: "Les cartes arrivent bientôt : tes boosters sont conservés." } });
    expect(document.body.textContent).toContain("8 boosters en réserve");
    expect(document.body.textContent).not.toContain("à ouvrir");
    cleanup();
    room({ boosters: 0, openBlocker: { code: "no_booster", message: "Tu n'as aucun booster à ouvrir." }, buyBlocker: { code: "insufficient_xp", message: "Il te manque 40 XP." } });
    expect(screen.getByText("Tu n'as aucun booster à ouvrir.")).toBeTruthy();
    expect(screen.getByText("Il te manque 40 XP.")).toBeTruthy();
    expect(openButton().disabled).toBe(true);
    expect(pack().disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: /Acheter pour/ }).disabled).toBe(true);
    tear();
    expect(mocks.open).not.toHaveBeenCalled();
  });

  it("achat : un double clic n'achète qu'une fois ; refus affiché tel quel", async () => {
    room();
    const buy = screen.getByRole("button", { name: /Acheter pour/ });
    act(() => { buy.click(); buy.click(); });
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Booster ajouté"));
    expect(mocks.buy).toHaveBeenCalledTimes(1);
    mocks.buy.mockResolvedValueOnce({ ok: false, reason: "refused", error: "Limite atteinte." });
    fireEvent.click(screen.getByRole("button", { name: /Acheter pour/ }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Limite atteinte."));
  });

  it("page rechargée après un refus : la même phrase n'est pas affichée deux fois", async () => {
    mocks.buy.mockResolvedValueOnce({ ok: false, reason: "refused", error: "Les cartes arrivent bientôt." });
    const view = room();
    fireEvent.click(screen.getByRole("button", { name: /Acheter pour/ }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Les cartes arrivent bientôt."));
    view.rerender(<BoosterRoom screen={{ ...screenData, cardsAvailable: false, buyBlocker: { code: "no_cards", message: "Les cartes arrivent bientôt." } }} renderedAt={new Date("2026-12-22T16:00:00Z")} soundEnabled />);
    expect(screen.getAllByText("Les cartes arrivent bientôt.")).toHaveLength(1);
  });

  it("refus faute de solde : seul le refus reste, pas la raison grise en plus", async () => {
    mocks.buy.mockResolvedValueOnce({ ok: false, reason: "refused", error: "Solde d'XP insuffisant." });
    const view = room();
    fireEvent.click(screen.getByRole("button", { name: /Acheter pour/ }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Solde d'XP insuffisant."));
    view.rerender(<BoosterRoom screen={{ ...screenData, xpBalance: 110, buyBlocker: { code: "insufficient_xp", message: "Il te manque 40 XP." } }} renderedAt={new Date("2026-12-22T16:00:00Z")} soundEnabled />);
    expect(screen.queryByText("Il te manque 40 XP.")).toBeNull();
  });

  it("sons et secousses : mémorisés sur l'appareil ; son coupé = aucun contexte audio", async () => {
    room();
    fireEvent.click(screen.getByRole("checkbox", { name: "Sons" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Secousses" }));
    expect(localStorage.getItem("gamenight:booster-sound")).toBe("off");
    expect(localStorage.getItem("gamenight:booster-shake")).toBe("off");
    fireEvent.click(openButton());
    expect((await screen.findByRole("dialog")).dataset.audio).toBe("false");
    expect(audioContexts).toHaveLength(0);
  });

  it("stockage bloqué : le réglage tient quand même jusqu'au rechargement", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("bloqué"); });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("bloqué"); });
    room();
    const toggle = screen.getByRole<HTMLInputElement>("checkbox", { name: "Secousses" });
    const before = toggle.checked;
    fireEvent.click(toggle);
    expect(toggle.checked).toBe(!before);
  });
});
