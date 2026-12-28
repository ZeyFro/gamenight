// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SteamSharePrompt } from "./SteamSharePrompt";

const mocks = vi.hoisted(() => ({ claim: vi.fn(), refuse: vi.fn(), recheck: vi.fn(), path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.path }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/app/profil/steam-share-actions", () => ({ claimSteamSharePrompt: mocks.claim, refuseSteamShare: mocks.refuse, recheckSteamPublic: mocks.recheck }));
const offer = { xp: true, tower: true, nowPlaying: true, isPublic: true, privacyUrl: "https://steamcommunity.com/profiles/1/edit/settings" };

beforeEach(() => { vi.clearAllMocks(); vi.useFakeTimers(); mocks.path = "/"; mocks.claim.mockResolvedValue(offer); mocks.refuse.mockResolvedValue(true); });
afterEach(() => { cleanup(); vi.useRealTimers(); document.body.innerHTML = ""; });
const wait = () => act(() => vi.advanceTimersByTimeAsync(2000));
const click = (name: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });

describe("fenêtre « Ton activité Steam est partagée »", () => {
  it("s'ouvre avec le focus sur la fenêtre ; Échap ferme sans rien couper ni réafficher", async () => {
    const view = render(<SteamSharePrompt pending />);
    await wait();
    const dialog = screen.getByRole("dialog", { name: "Ton activité Steam est partagée" });
    expect(document.activeElement).toBe(dialog);
    expect(dialog.textContent).toContain("De l’XP quand tu joues.");
    await act(async () => { fireEvent.keyDown(dialog, { key: "Escape" }); });
    expect(screen.queryByRole("dialog")).toBeNull();
    mocks.path = "/potes";
    view.rerender(<SteamSharePrompt pending />);
    await wait();
    expect(mocks.claim).toHaveBeenCalledTimes(1);
    expect(mocks.refuse).not.toHaveBeenCalled();
  });

  it("n'annonce ni XP ni défis éteints, et reste ouverte quand la page se rafraîchit", async () => {
    mocks.claim.mockResolvedValue({ ...offer, xp: false, tower: false, nowPlaying: false });
    const view = render(<SteamSharePrompt pending />);
    await wait();
    view.rerender(<SteamSharePrompt pending={false} />);
    const text = screen.getByRole("dialog").textContent;
    expect(text).not.toContain("rapporte");
    expect(text).toContain("ton dernier jeu lancé.");
    expect(text).not.toContain("jeu en cours");
  });

  it.each([["D’accord", 0], ["Ne pas partager", 1]])("« %s » : %i refus envoyé, et ferme", async (name, refus) => {
    render(<SteamSharePrompt pending />);
    await wait();
    await click(name);
    expect(mocks.refuse).toHaveBeenCalledTimes(refus);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("profil privé : explique, vérifie, puis confirme", async () => {
    mocks.claim.mockResolvedValue({ ...offer, isPublic: false });
    mocks.recheck.mockResolvedValueOnce("private").mockResolvedValueOnce("public");
    render(<SteamSharePrompt pending />);
    await wait();
    expect(screen.getByRole("link", { name: "Ouvre tes réglages de confidentialité Steam" }).getAttribute("href")).toBe(offer.privacyUrl);
    expect(screen.queryByRole("button", { name: "D’accord" })).toBeNull();
    await click("C’est fait, vérifier");
    expect(screen.getByRole("status").textContent).toContain("Toujours privé");
    await click("C’est fait, vérifier");
    expect(screen.getByRole("button", { name: "D’accord" })).toBeTruthy();
    expect(mocks.refuse).not.toHaveBeenCalled();
  });

  it("attend qu'une autre fenêtre soit fermée, sans consommer l'affichage", async () => {
    document.body.insertAdjacentHTML("beforeend", '<div role="dialog" id="autre"></div>');
    render(<SteamSharePrompt pending />);
    await wait();
    expect(mocks.claim).not.toHaveBeenCalled();
    document.getElementById("autre")!.remove();
    await wait();
    expect(mocks.claim).toHaveBeenCalledTimes(1);
  });

  it.each([["/sessions", 0], ["/bienvenue", 0], ["/profil/parametres", 1]])("page %s : %i ouverture", async (path, calls) => {
    mocks.path = path;
    render(<SteamSharePrompt pending />);
    await wait();
    expect(mocks.claim).toHaveBeenCalledTimes(calls);
  });

  it("refus en échec : la fenêtre reste ouverte et le dit", async () => {
    mocks.refuse.mockResolvedValue(false);
    render(<SteamSharePrompt pending />);
    await wait();
    await click("Ne pas partager");
    expect(screen.getByRole("status").textContent).toContain("Ça n’a pas marché");
  });

  it("onglet caché : rien ne s'allume avant qu'il soit à l'écran", async () => {
    let visibility = "hidden";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
    render(<SteamSharePrompt pending />);
    await wait();
    expect(mocks.claim).not.toHaveBeenCalled();
    visibility = "visible";
    await wait();
    expect(mocks.claim).toHaveBeenCalledTimes(1);
  });

  it("rien à demander : aucun appel", async () => {
    render(<SteamSharePrompt pending={false} />);
    await wait();
    expect(mocks.claim).not.toHaveBeenCalled();
  });
});
