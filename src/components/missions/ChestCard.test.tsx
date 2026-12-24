// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
import { CHEST_OPENING_MS, ChestCard } from "./ChestCard";

const props = { title: "Coffre du jour", state: "CLAIMABLE" as const, hint: "Tout est prêt.", cardsAvailable: true };
const openButton = () => screen.getByRole("button", { name: /Ouvrir le coffre/ });
const media = (reduced: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: reduced }));

beforeEach(() => media(false));
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); vi.restoreAllMocks(); delete document.documentElement.dataset.ambientMotion; });

describe("ChestCard", () => {
  it("double clic : une seule ouverture ; l'animation n'attend que la réponse, puis le total du serveur et le lien", async () => {
    vi.useFakeTimers();
    let answer!: (value: { ok: true; boosters: number }) => void;
    const action = vi.fn(() => new Promise<{ ok: true; boosters: number }>((resolve) => { answer = resolve; }));
    render(<ChestCard {...props} action={action} />);
    const button = openButton();
    button.focus();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(action).toHaveBeenCalledTimes(1);
    const card = screen.getByRole("group", { name: "Coffre du jour" });
    act(() => vi.advanceTimersByTime(10_000));
    expect(card.dataset.step).toBe("waiting");
    await act(async () => answer({ ok: true, boosters: 7 }));
    expect(card.dataset.step).toBe("opening");
    fireEvent.click(screen.getByRole("button"));
    expect(action).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("");
    act(() => vi.advanceTimersByTime(CHEST_OPENING_MS));
    expect(screen.getByRole("status").textContent).toContain("+1 booster");
    expect(screen.getByRole("status").textContent).toContain("Tu en as 7 en réserve.");
    const link = screen.getByRole("link", { name: /Ouvrir mes boosters/ });
    expect(link.getAttribute("href")).toBe("/cartes");
    expect(document.activeElement).toBe(link);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it.each([["système", true, undefined], ["application", false, "off"]])("animations réduites (%s), au clavier : résultat direct", async (_, reduced, ambient) => {
    media(reduced as boolean);
    if (ambient) document.documentElement.dataset.ambientMotion = ambient as string;
    const user = userEvent.setup();
    render(<ChestCard {...props} action={async () => ({ ok: true, boosters: 4, credited: 2 })} />);
    await user.tab();
    expect(document.activeElement).toBe(openButton());
    await user.keyboard("{Enter}");
    expect(screen.getByRole("status").textContent).toContain("+2 boosters");
    expect(document.activeElement).toBe(screen.getByRole("link", { name: /Ouvrir mes boosters/ }));
  });

  it("refus : phrase du serveur telle quelle, données rechargées, nouvel essai possible", async () => {
    const action = vi.fn(async () => ({ ok: false as const, reason: "refused" as const, error: "Le coffre du jour est déjà ouvert. Reviens demain !" }));
    render(<ChestCard {...props} action={action} />);
    await userEvent.click(openButton());
    expect(screen.getByRole("status").textContent).toBe("Le coffre du jour est déjà ouvert. Reviens demain !");
    expect(router.refresh).toHaveBeenCalledTimes(1);
    await userEvent.click(openButton());
    expect(action).toHaveBeenCalledTimes(2);
  });

  it("panne : message clair, erreur journalisée, nouvel essai possible", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(<ChestCard {...props} action={async () => { throw new Error("réseau"); }} />);
    await userEvent.click(openButton());
    expect(screen.getByRole("status").textContent).toContain("Le coffre n’a pas répondu");
    expect(log).toHaveBeenCalled();
    expect(openButton().getAttribute("aria-disabled")).toBe("false");
  });

  it("verrouillé : aucun bouton ; déjà ouvert : lien vers les boosters", () => {
    const action = vi.fn();
    const view = render(<ChestCard {...props} state="LOCKED" action={action} />);
    expect(screen.getByText("Verrouillé")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    view.rerender(<ChestCard {...props} state="CLAIMED" action={action} />);
    expect(screen.getByText("Ouvert")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Ouvrir mes boosters/ })).toBeTruthy();
    cleanup();
    render(<ChestCard {...props} state="CLAIMED" cardsAvailable={false} action={vi.fn()} />); // sans carte, on ne promet pas d'ouvrir
    expect(screen.getByRole("link", { name: /Voir mes boosters/ })).toBeTruthy();
    expect(action).not.toHaveBeenCalled();
  });
});
