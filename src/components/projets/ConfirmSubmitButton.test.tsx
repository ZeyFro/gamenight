// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmSubmitButton } from "./ConfirmSubmitButton";

/**
 * C083 (ETAT.md) : la clôture d'un projet doit demander une confirmation. Le bouton reste un
 * `submit` ; c'est `window.confirm` qui décide si le formulaire part, et l'action serveur reste
 * seule juge des droits.
 */
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderInForm(children: React.ReactNode) {
  const onSubmit = vi.fn((event: React.FormEvent<HTMLFormElement>) => event.preventDefault());
  render(<form onSubmit={onSubmit}>{children}</form>);
  return onSubmit;
}

describe("(C083) confirmation avant clôture d'un projet", () => {
  it("refuser la confirmation n'envoie pas le formulaire", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const onSubmit = renderInForm(
      <ConfirmSubmitButton message="Clôturer ce projet ? Plus aucune candidature ne sera acceptée.">
        Clôturer le projet maintenant
      </ConfirmSubmitButton>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Clôturer le projet maintenant" }));
    expect(confirm).toHaveBeenCalledWith("Clôturer ce projet ? Plus aucune candidature ne sera acceptée.");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("accepter la confirmation laisse partir le formulaire", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const onSubmit = renderInForm(
      <ConfirmSubmitButton message="Clôturer ce projet ?">Clôturer</ConfirmSubmitButton>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Clôturer" }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("la page projet utilise cette confirmation pour clôturer et supprimer", () => {
    const page = readFileSync("src/app/projets/[id]/page.tsx", "utf8");
    expect(page).toContain('message="Clôturer ce projet ? Plus aucune candidature ne sera acceptée."');
    expect(page).toContain('message="Supprimer définitivement ce projet et ses fils Discord ?');
  });
});
