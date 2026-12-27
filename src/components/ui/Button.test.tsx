// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button, SubmitButton } from "./Button";
import { ActionForm } from "../ActionForm";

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

describe("boutons hors `Button` (#1218)", () => {
  it.each([
    ["SubmitButton dans un formulaire à action", (action: () => Promise<void>) => <form action={action}><SubmitButton>Nommer</SubmitButton></form>],
    ["bouton nu dans ActionForm", (action: () => Promise<void>) => <ActionForm action={action}><button type="submit">Nommer</button></ActionForm>],
  ])("%s : un seul envoi, puis le bouton revient", async (_name, view) => {
    let finish = () => {};
    const action = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(view(action));
    const user = userEvent.setup();
    const submit = screen.getByRole<HTMLButtonElement>("button", { name: "Nommer" });
    await user.click(submit);
    expect(submit.disabled).toBe(true);
    await user.click(submit);
    expect(action).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(submit.disabled).toBe(false);
  });
});

describe("boutons nus restants (#1233)", () => {
  it.each(["equipes/gestion", "tower", "ce-soir"])("/%s : aucun bouton d'envoi nu, qui partirait en double", (page) => {
    const source = readFileSync(path.join(__dirname, "../../app", page, "page.tsx"), "utf8");
    expect(source).not.toMatch(/<button type="submit"/);
  });
});
