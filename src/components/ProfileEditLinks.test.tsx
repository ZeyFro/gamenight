// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/profil/pc-config-actions", () => ({ updatePcConfigAction: vi.fn() }));

import { ProfileEditLinks, PC_CONFIG_EDIT_HREF } from "./ProfileEditLinks";
import { PcConfigForm } from "./PcConfigForm";

describe("lien « Ma config PC » depuis /profil", () => {
  it("« Modifier mon profil » et « Ma config PC » mènent aux paramètres, le second à l'ancre du formulaire", () => {
    render(<ProfileEditLinks />);
    expect(screen.getByRole("link", { name: /Modifier mon profil/ }).getAttribute("href")).toBe("/profil/parametres");
    expect(screen.getByRole("link", { name: /Ma config PC/ }).getAttribute("href")).toBe("/profil/parametres#pc-config");
    expect(PC_CONFIG_EDIT_HREF).toBe("/profil/parametres#pc-config");
  });
});

describe("aperçu public de la config PC", () => {
  it("config renseignée : montre exactement les champs publics, rien d'autre", () => {
    const { container } = render(<PcConfigForm config={{ cpu: "Ryzen 7", gpu: null, ram: "32 Go", peripherals: null }} />);
    const preview = container.querySelector('[aria-label="Aperçu du rendu public"]');
    expect(preview?.textContent).toContain("Ryzen 7");
    expect(preview?.textContent).toContain("32 Go");
    expect(preview?.textContent).not.toContain("Carte graphique");
    expect(preview?.querySelector('section[aria-label="Config PC"]')).toBeTruthy();
  });

  it("aucune config : état vide, aucun bloc public", () => {
    const { container } = render(<PcConfigForm config={null} />);
    const preview = container.querySelector('[aria-label="Aperçu du rendu public"]');
    expect(preview?.textContent).toContain("Rien n’est affiché".replace("’", "'"));
    expect(preview?.querySelector('section[aria-label="Config PC"]')).toBeNull();
  });
});
