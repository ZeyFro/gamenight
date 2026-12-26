// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "./Button";

afterEach(cleanup);

describe("Button dans un formulaire à action (#1197)", () => {
  it("se grise pendant l'envoi : un second clic ne renvoie rien, puis le bouton revient", async () => {
    let finish = () => {};
    const action = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(
      <form action={action}>
        <Button type="submit">Créer le projet</Button>
        <Button type="button">Autre</Button>
      </form>,
    );
    const user = userEvent.setup();
    const submit = screen.getByRole<HTMLButtonElement>("button", { name: "Créer le projet" });

    await user.click(submit);
    expect(submit.disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Autre" }).disabled).toBe(false);
    await user.click(submit);
    expect(action).toHaveBeenCalledTimes(1);

    await act(async () => finish());
    expect(submit.disabled).toBe(false);
  });
});
