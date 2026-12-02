// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmSubmitButton } from "./ConfirmSubmitButton";

/**
 * C083 (ETAT.md) : la clôture et la suppression d'un projet demandent une confirmation.
 * Le testeur avait vu l'action partir sans boîte visible : la confirmation est donc rendue
 * DANS la page (deux clics), jamais par `window.confirm`.
 */
afterEach(cleanup);

function renderInForm(children: React.ReactNode) {
  const onSubmit = vi.fn((event: React.FormEvent<HTMLFormElement>) => event.preventDefault());
  render(<form onSubmit={onSubmit}>{children}</form>);
  return onSubmit;
}

const CLOSE_MESSAGE = "Clôturer ce projet ? Plus aucune candidature ne sera acceptée.";

describe("(C083) confirmation avant clôture d'un projet", () => {
  it("le premier clic n'envoie rien et affiche la confirmation dans la page", () => {
    const onSubmit = renderInForm(
      <ConfirmSubmitButton message={CLOSE_MESSAGE}>Clôturer le projet maintenant</ConfirmSubmitButton>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Clôturer le projet maintenant" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe(CLOSE_MESSAGE);
    expect(screen.getByRole("button", { name: "Confirmer" })).toBeTruthy();
  });

  it("« Confirmer » envoie le formulaire une fois", () => {
    const onSubmit = renderInForm(
      <ConfirmSubmitButton message={CLOSE_MESSAGE}>Clôturer</ConfirmSubmitButton>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Clôturer" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmer" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("« Annuler » revient à l'état initial sans rien envoyer", () => {
    const onSubmit = renderInForm(
      <ConfirmSubmitButton message={CLOSE_MESSAGE}>Supprimer le projet</ConfirmSubmitButton>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Supprimer le projet" }));
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Supprimer le projet" })).toBeTruthy();
  });

  it("n'utilise aucun dialogue natif bloquant", () => {
    const confirm = vi.spyOn(window, "confirm");
    const onSubmit = renderInForm(
      <ConfirmSubmitButton message={CLOSE_MESSAGE}>Clôturer</ConfirmSubmitButton>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Clôturer" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmer" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    confirm.mockRestore();
  });

  it("la page projet utilise cette confirmation pour clôturer et supprimer", () => {
    const page = readFileSync("src/app/projets/[id]/page.tsx", "utf8");
    expect(page).toContain('message="Clôturer ce projet ? Plus aucune candidature ne sera acceptée."');
    expect(page).toContain('message="Supprimer définitivement ce projet et ses fils Discord ?');
  });
});
