// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
const ask = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/app/assistant/actions", () => ({ askAssistantAction: ask }));
vi.mock("@/components/assistant/AssistantDraft", () => ({ AssistantDraft: () => null }));

import { AssistantView } from "@/components/assistant/AssistantView";
import { V6AskBar } from "./V6AskBar";

const form = { games: [], potes: [], teamOptions: [], minDate: "2026-12-26", visibilityEnabled: false, tagOptions: [] };

describe("barre « Que veux-tu faire ? »", () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("avant le chargement du JavaScript : ni envoi possible, ni phrase dans l'adresse (#1129)", () => {
    const page = document.createElement("div");
    page.innerHTML = renderToString(<V6AskBar />);
    // Bouton inactif : ni clic ni touche Entrée n'envoient le formulaire. Sans `name`, rien ne peut entrer dans l'adresse.
    expect(page.querySelector("button[type=submit]")).toHaveProperty("disabled", true);
    expect(page.querySelector("[name]")).toBeNull();
    render(<V6AskBar />);
    expect(screen.getByRole("button")).toHaveProperty("disabled", false);
  });

  it("ouvre /assistant avec le texte rempli, sans rien envoyer ni le mettre dans l'adresse", () => {
    render(<V6AskBar />);
    const field = screen.getByLabelText("Que veux-tu faire ?");
    fireEvent.change(field, { target: { value: "Soirée vendredi 21h" } });
    fireEvent.submit(field.closest("form")!);
    expect(push).toHaveBeenCalledWith("/assistant");
    cleanup();

    // Le fondu entre deux pages monte l'assistant, le démonte, puis le remonte : la demande doit survivre.
    vi.useFakeTimers();
    render(<AssistantView initialDraft={null} initialError={null} form={form} />);
    cleanup();
    render(<AssistantView initialDraft={null} initialError={null} form={form} />);
    const input = screen.getByLabelText("Que veux-tu faire ?");
    expect(input).toHaveProperty("value", "Soirée vendredi 21h");
    expect(document.activeElement).toBe(input);
    expect(ask).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    cleanup();

    // La demande ne sert qu'une fois.
    render(<AssistantView initialDraft={null} initialError={null} form={form} />);
    expect(screen.getByLabelText("Que veux-tu faire ?")).toHaveProperty("value", "");
  });
});
