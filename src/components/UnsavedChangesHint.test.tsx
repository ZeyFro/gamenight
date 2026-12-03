// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { UnsavedChangesHint } from "./UnsavedChangesHint";

function Form({ savedMessage }: { savedMessage?: string }) {
  return (
    <form>
      <select aria-label="Cadre" defaultValue="">
        <option value="">Aucun</option>
        <option value="frame-gold">Cadre or</option>
      </select>
      <UnsavedChangesHint savedMessage={savedMessage} />
    </form>
  );
}

describe("UnsavedChangesHint", () => {
  afterEach(cleanup);

  it("signale « Modifications non enregistrées » dès qu'un menu change", () => {
    render(<Form />);
    expect(screen.getByRole("status").textContent).toBe("");
    fireEvent.change(screen.getByLabelText("Cadre"), { target: { value: "frame-gold" } });
    expect(screen.getByRole("status").textContent).toBe("Modifications non enregistrées");
  });

  it("affiche la confirmation après enregistrement, remplacée par l'alerte au changement suivant", () => {
    render(<Form savedMessage="Personnalisation enregistrée." />);
    expect(screen.getByRole("status").textContent).toBe("Personnalisation enregistrée.");
    fireEvent.change(screen.getByLabelText("Cadre"), { target: { value: "frame-gold" } });
    expect(screen.getByRole("status").textContent).toBe("Modifications non enregistrées");
  });
});
