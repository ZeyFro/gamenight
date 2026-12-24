// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ announceAppUpdateAction: vi.fn(), retryAppUpdateAction: vi.fn() }));
vi.mock("@/app/admin/nouveautes/actions", () => actions);
import { AppUpdateAnnounceDialog, AppUpdateRetryDialog } from "./AppUpdateAnnounceDialog";

const dialog = (fingerprint: string) => <AppUpdateAnnounceDialog communityId="c1" serverName="Recette" fingerprint={fingerprint} />;
const open = () => fireEvent.click(screen.getByRole("button", { name: "Annoncer sur Recette" }));
const confirm = () => screen.queryByRole("button", { name: "Oui, annoncer" });
const sent = () => actions.announceAppUpdateAction.mock.calls.map(([, form]) => (form as FormData).get("fingerprint"));
beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

it("message changé : la fenêtre ouverte garde son empreinte et n'offre plus d'envoyer avant d'être refermée", async () => {
  actions.announceAppUpdateAction.mockResolvedValue("changed");
  const view = render(dialog("ancienne"));
  open();
  // La page relue donne la nouvelle empreinte pendant que la fenêtre est ouverte.
  view.rerender(dialog("nouvelle"));
  fireEvent.click(confirm()!);
  expect((await screen.findByRole("alert")).textContent).toMatch(/a changé/);
  expect(sent()).toEqual(["ancienne"]);
  expect(confirm()).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
  open();
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(confirm()!);
  await waitFor(() => expect(sent()).toEqual(["ancienne", "nouvelle"]));
});

it("autre refus : on peut réessayer, avec la même empreinte", async () => {
  actions.announceAppUpdateAction.mockResolvedValue("rate");
  const view = render(dialog("ancienne"));
  open();
  fireEvent.click(confirm()!);
  await screen.findByRole("alert");
  view.rerender(dialog("nouvelle"));
  fireEvent.click(confirm()!);
  await waitFor(() => expect(sent()).toEqual(["ancienne", "ancienne"]));
});

it("relance : montre le message d'origine et vise la livraison en échec", async () => {
  actions.retryAppUpdateAction.mockResolvedValue("not_failed");
  render(<AppUpdateRetryDialog communityId="c1" serverName="Recette" deliveryId="d1" message={{ title: "Titre", description: "• **Gras** : texte" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Réessayer sur Recette" }));
  expect(screen.getByRole("dialog").textContent).toContain("Titre• Gras : texte");
  fireEvent.click(screen.getByRole("button", { name: "Oui, réessayer" }));
  expect((await screen.findByRole("alert")).textContent).toMatch(/plus en échec/);
  const form = actions.retryAppUpdateAction.mock.calls[0][1] as FormData;
  expect([form.get("communityId"), form.get("deliveryId")]).toEqual(["c1", "d1"]);
});
