// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { V6RecapDeck } from "./V6RecapDeck";

const scrollTo = vi.fn();
beforeEach(() => {
  scrollTo.mockReset();
  Element.prototype.scrollTo = scrollTo;
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("les flèches changent de carte, sauf avec Maj ou dans le texte à copier", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText: () => Promise.reject(new Error("refus")) } });
  render(<V6RecapDeck title="Bilan" share="Mon année" slides={["a", "b", "c"].map((id) => ({ id, label: id, content: id }))} />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copier le résumé" })); });
  const text = screen.getByLabelText("Résumé à copier");
  for (const key of ["ArrowRight", "ArrowLeft", "Home", "End"]) {
    // `true` : la touche garde son effet normal (curseur, sélection).
    expect(fireEvent.keyDown(text, { key })).toBe(true);
    expect(fireEvent.keyDown(screen.getByRole("group"), { key, shiftKey: true })).toBe(true);
  }
  expect(scrollTo).not.toHaveBeenCalled();
  expect(fireEvent.keyDown(screen.getByRole("group"), { key: "ArrowRight" })).toBe(false);
  expect(scrollTo).toHaveBeenCalledTimes(1);
});
