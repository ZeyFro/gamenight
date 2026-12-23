// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { APPEARANCE_COLORS, DEFAULT_APPEARANCE, serializeAppearance } from "@/lib/appearance";
import { ModeToggle } from "@/components/app/ModeToggle";
import { AppearanceForm } from "./AppearanceForm";

const root = document.documentElement;
beforeEach(() => { root.dataset.gnAppearance = serializeAppearance(DEFAULT_APPEARANCE); });
afterEach(() => { cleanup(); document.cookie = "gn_apparence=; Max-Age=0; Path=/"; root.removeAttribute("style"); });

describe("réglage de l'apparence", () => {
  it("applique et mémorise le mode et la couleur, en gardant l'autre choix", () => {
    render(<><AppearanceForm initial={DEFAULT_APPEARANCE} colors={APPEARANCE_COLORS} /><ModeToggle initial={DEFAULT_APPEARANCE} /></>);
    fireEvent.click(screen.getByRole("button", { name: "Menthe" }));
    expect(root.style.getPropertyValue("--gn-brand")).toBe("#49ddb6");
    fireEvent.click(screen.getByRole("button", { name: "Clair" }));
    expect(root.dataset.gnMode).toBe("light");
    expect(document.cookie).toContain("gn_apparence=light.49ddb6");
    expect(screen.getByRole("button", { name: "Menthe" }).getAttribute("aria-pressed")).toBe("true");
    // L'en-tête suit le même choix.
    fireEvent.click(screen.getByRole("button", { name: /Mode clair, passer en sombre/ }));
    expect(document.cookie).toContain("gn_apparence=dark.49ddb6");
    expect(screen.getByRole("button", { name: "Sombre" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("accepte une couleur libre", () => {
    render(<AppearanceForm initial={DEFAULT_APPEARANCE} colors={APPEARANCE_COLORS} />);
    fireEvent.change(screen.getByLabelText(/Couleur libre/), { target: { value: "#123456" } });
    expect(document.cookie).toContain("gn_apparence=dark.123456");
  });
});
