// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { ConfirmSubmitButton } from "./ConfirmSubmitButton";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function setup(answer: boolean) {
  vi.spyOn(window, "confirm").mockReturnValue(answer);
  const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
  render(<form onSubmit={onSubmit}><ConfirmSubmitButton message="Clôturer ?">Clôturer le projet maintenant</ConfirmSubmitButton></form>);
  fireEvent.click(screen.getByRole("button", { name: "Clôturer le projet maintenant" }));
  return onSubmit;
}

describe("ConfirmSubmitButton (clôture de projet, C083)", () => {
  it("n'envoie rien si la confirmation est refusée", () => {
    expect(setup(false)).not.toHaveBeenCalled();
    expect(window.confirm).toHaveBeenCalledWith("Clôturer ?");
  });
  it("envoie le formulaire une fois confirmé", () => {
    expect(setup(true)).toHaveBeenCalledTimes(1);
  });
});
