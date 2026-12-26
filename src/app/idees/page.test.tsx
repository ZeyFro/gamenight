// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { IdeaView } from "@/lib/idea-box/service";

const mocks = vi.hoisted(() => ({ user: vi.fn(), read: vi.fn(), push: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), support: vi.fn(), status: vi.fn(), hide: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("./reads", () => ({ getIdeasScreen: mocks.read }));
vi.mock("./actions", () => ({
  createIdeaAction: mocks.create, updateIdeaAction: mocks.update, deleteIdeaAction: mocks.remove,
  supportIdeaAction: mocks.support, setIdeaStatusAction: mocks.status, setIdeaHiddenAction: mocks.hide,
}));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (path: string) => { throw new Error(`REDIRECT ${path}`); },
  useRouter: () => ({ push: mocks.push }),
}));
import IdeasPage from "./page";

const idea = (over: Partial<IdeaView> = {}): IdeaView => ({
  id: "i1", title: "Un tournoi", body: "Le samedi", status: "NEW", refusalReason: null, createdAt: new Date("2026-12-12T18:00:00Z"),
  author: { name: "Melah", discordAvatar: null }, supports: 4, supportedByMe: false, isMine: false, canEdit: false, hidden: false, ...over,
} as IdeaView);
const page = (query: Record<string, string> = {}) => IdeasPage({ searchParams: Promise.resolve(query) });
const show = async (ideas: IdeaView[], over: { hasMore?: boolean; isAdmin?: boolean } = {}, query: Record<string, string> = {}) => {
  mocks.read.mockResolvedValue({ state: "ok", ideas, hasMore: false, isAdmin: false, ...over });
  render(await page(query));
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  // jsdom ne connaît pas les fenêtres natives.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  for (const name of ["IDEA_BOX_ENABLED", "V6_ENABLED", "NEW_DESIGN_ENABLED"]) vi.stubEnv(name, "true");
  mocks.user.mockResolvedValue({ id: "u1" });
  for (const action of [mocks.create, mocks.update, mocks.remove, mocks.support, mocks.status, mocks.hide]) action.mockResolvedValue({ ok: true });
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("/idees", () => {
  it.each(["IDEA_BOX_ENABLED", "V6_ENABLED"])("%s éteint : page introuvable, sans lire la session", async (name) => {
    vi.stubEnv(name, "");
    await expect(page()).rejects.toThrow("NOT_FOUND");
    expect(mocks.user).not.toHaveBeenCalled();
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("sans session ou sans adhésion : retour à l'accueil", async () => {
    mocks.user.mockResolvedValue(null);
    await expect(page()).rejects.toThrow("REDIRECT /");
    mocks.user.mockResolvedValue({ id: "u1" });
    mocks.read.mockResolvedValue({ state: "not_member" });
    await expect(page()).rejects.toThrow("REDIRECT /");
  });

  it("les plus soutenues d'abord ; tri et page viennent de l'adresse, une page farfelue retombe sur la première", async () => {
    await show([]);
    expect(mocks.read).toHaveBeenLastCalledWith("top", 1, undefined);
    expect(screen.getByText(/Aucune idée pour l’instant/)).toBeTruthy();
    cleanup();
    await show([idea()], { hasMore: true }, { tri: "recentes", page: "2" });
    expect(mocks.read).toHaveBeenLastCalledWith("recent", 2, undefined);
    expect(screen.getByRole("link", { name: "Les plus récentes" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: /Page précédente/ }).getAttribute("href")).toBe("/idees?tri=recentes");
    expect(screen.getByRole("link", { name: /Page suivante/ }).getAttribute("href")).toBe("/idees?tri=recentes&page=3");
    for (const bad of ["-1", "1.5", "abc", "99999999"]) { cleanup(); await show([], {}, { page: bad }); expect(mocks.read).toHaveBeenLastCalledWith("top", 1, undefined); }
  });

  it("depuis une notification : l'idée est en haut, une seule fois ; disparue, on le dit", async () => {
    const mine = idea({ isMine: true });
    mocks.read.mockResolvedValue({ state: "ok", ideas: [idea({ id: "i2", title: "Autre" }), mine], hasMore: false, isAdmin: false, focus: mine });
    render(await page({ idee: "i1" }));
    expect(mocks.read).toHaveBeenLastCalledWith("top", 1, "i1");
    expect(within(screen.getByRole("region", { name: "Ton idée" })).getByText("Un tournoi")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 3 }).map((title) => title.textContent)).toEqual(["Un tournoi", "Autre"]);
    cleanup();
    mocks.read.mockResolvedValue({ state: "ok", ideas: [], hasMore: false, isAdmin: false, focus: null });
    render(await page({ idee: "partie" }));
    expect(screen.getByText("Cette idée n’est plus visible.")).toBeTruthy();
  });

  it("soutenir compte tout de suite, une seule fois malgré deux clics, et revient en arrière en cas de refus", async () => {
    await show([idea()]);
    const button = screen.getByRole("button", { name: "Soutenir « Un tournoi », 4 soutiens" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(mocks.support.mock.calls).toEqual([["i1", true]]);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(within(button).getByText("5")).toBeTruthy();
    await act(async () => {});
    await act(async () => { fireEvent.click(button); });
    expect(mocks.support).toHaveBeenLastCalledWith("i1", false);
    expect(within(button).getByText("4")).toBeTruthy();
    mocks.support.mockResolvedValue({ ok: false, error: "Cette idée n’existe plus." });
    await act(async () => { fireEvent.click(button); });
    expect(screen.getByRole("alert").textContent).toBe("Cette idée n’existe plus.");
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("sa propre idée ne se soutient pas ; modifier et supprimer seulement si c'est permis ; gérer pour les admins", async () => {
    await show([idea({ isMine: true, canEdit: true }), idea({ id: "i2", title: "Refus", status: "REFUSED", refusalReason: "Trop cher" })]);
    expect(screen.queryByRole("button", { name: /Soutenir « Un tournoi/ })).toBeNull();
    expect(screen.getByText("Trop cher")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^(Modifier|Supprimer) / }).map((button) => button.getAttribute("aria-label"))).toEqual(["Modifier « Un tournoi »", "Supprimer « Un tournoi »"]);
    expect(screen.queryByRole("button", { name: /^Gérer/ })).toBeNull();
    click("Supprimer « Un tournoi »");
    expect(mocks.remove).not.toHaveBeenCalled();
    click("Supprimer");
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Idée supprimée."));
    expect(mocks.remove).toHaveBeenCalledWith("i1");
  });

  it("proposer : la saisie reste en cas de refus, puis l'idée part et on voit les plus récentes", async () => {
    await show([]);
    click("Proposer une idée");
    const dialog = within(screen.getByRole("dialog"));
    const send = dialog.getByRole("button", { name: "Envoyer mon idée" }) as HTMLButtonElement;
    fireEvent.change(dialog.getByLabelText(/Ton idée/), { target: { value: "Titre" } });
    fireEvent.change(dialog.getByLabelText(/Explique/), { target: { value: "   " } });
    expect(send.disabled).toBe(true);
    fireEvent.change(dialog.getByLabelText(/Explique/), { target: { value: "Texte" } });
    mocks.create.mockResolvedValueOnce({ ok: false, error: "Tu as déjà proposé 3 idées aujourd’hui." });
    fireEvent.click(send);
    await waitFor(() => expect(dialog.getByRole("alert").textContent).toMatch(/3 idées/));
    expect((dialog.getByLabelText(/Ton idée/) as HTMLInputElement).value).toBe("Titre");
    await waitFor(() => expect(send.disabled).toBe(false));
    fireEvent.click(send);
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/idees?tri=recentes"));
    expect(mocks.create).toHaveBeenLastCalledWith("Titre", "Texte");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("admin : un refus exige un mot ; une idée masquée ne peut qu'être rendue visible", async () => {
    await show([idea(), idea({ id: "i2", title: "Cachée", hidden: true })], { isAdmin: true });
    click("Gérer « Un tournoi »");
    fireEvent.change(screen.getByLabelText("État"), { target: { value: "REFUSED" } });
    const save = screen.getByRole("button", { name: "Enregistrer l’état" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Pourquoi/), { target: { value: "Trop cher" } });
    fireEvent.click(save);
    await waitFor(() => expect(mocks.status).toHaveBeenCalledWith("i1", "REFUSED", "Trop cher"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    click("Gérer « Cachée »");
    expect(screen.queryByLabelText("État")).toBeNull();
    click("Rendre visible");
    await waitFor(() => expect(mocks.hide).toHaveBeenCalledWith("i2", false));
  });
});
