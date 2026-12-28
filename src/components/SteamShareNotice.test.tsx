// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SteamShareNotice } from "./SteamShareNotice";

const mocks = vi.hoisted(() => ({ get: vi.fn(), confirm: vi.fn(), refuse: vi.fn(), path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.path }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/app/profil/steam-share-actions", () => ({ getSteamShareNotice: mocks.get, confirmSteamShareNotice: mocks.confirm, refuseSteamShare: mocks.refuse }));
const notice = { xp: true, tower: true, nowPlaying: true, isPublic: true, privacyUrl: "https://steamcommunity.com/profiles/1/edit/settings" };

let visibility = "visible";
beforeEach(() => {
  vi.clearAllMocks(); vi.useFakeTimers(); mocks.path = "/"; visibility = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  mocks.get.mockResolvedValue(notice); mocks.confirm.mockResolvedValue(true); mocks.refuse.mockResolvedValue(true);
});
afterEach(() => { cleanup(); vi.useRealTimers(); document.body.innerHTML = ""; });
const wait = () => act(() => vi.advanceTimersByTimeAsync(2000));
const click = (name: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });

describe("information « Ton activité Steam est partagée »", () => {
  it.each(["/", "/profil", "/profil/jeux"])("s'affiche sur %s, puis confirme le partage une seule fois", async (path) => {
    mocks.path = path;
    const view = render(<SteamShareNotice pending />);
    await wait();
    const dialog = screen.getByRole("dialog", { name: "Ton activité Steam est partagée" });
    expect(document.activeElement).toBe(dialog);
    expect(dialog.textContent).toContain("Le temps joué avant ce partage ne compte pas.");
    view.rerender(<SteamShareNotice pending={false} />);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
  });

  it("ailleurs : rien n'est demandé ni activé", async () => {
    mocks.path = "/potes";
    render(<SteamShareNotice pending />);
    await wait();
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.confirm).not.toHaveBeenCalled();
  });

  it("onglet caché : le partage attend que la fenêtre soit à l'écran", async () => {
    mocks.get.mockImplementation(async () => { visibility = "hidden"; return notice; });
    render(<SteamShareNotice pending />);
    await wait();
    expect(mocks.confirm).not.toHaveBeenCalled();
    visibility = "visible";
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
  });

  it("attend qu'une autre fenêtre soit fermée", async () => {
    document.body.insertAdjacentHTML("beforeend", '<div role="dialog" id="autre"></div>');
    render(<SteamShareNotice pending />);
    await wait();
    expect(mocks.get).not.toHaveBeenCalled();
    document.getElementById("autre")!.remove();
    await wait();
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
  });

  it("« Ne pas partager » coupe en un clic et ferme ; « J’ai compris » ferme sans couper", async () => {
    render(<SteamShareNotice pending />);
    await wait();
    await click("Ne pas partager");
    expect(mocks.refuse).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    render(<SteamShareNotice pending />);
    await wait();
    await click("J’ai compris");
    expect(mocks.refuse).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("partage non commencé (refus ailleurs, erreur) : la fenêtre se ferme", async () => {
    mocks.confirm.mockResolvedValue(false);
    render(<SteamShareNotice pending />);
    await wait();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("déjà montrée : aucun appel", async () => {
    render(<SteamShareNotice pending={false} />);
    await wait();
    expect(mocks.get).not.toHaveBeenCalled();
  });
});
