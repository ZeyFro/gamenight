// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
  afterEach(cleanup);

  it("ouvre /assistant avec le texte rempli, sans rien envoyer ni le mettre dans l'adresse", () => {
    render(<V6AskBar />);
    const field = screen.getByLabelText("Que veux-tu faire ?");
    fireEvent.change(field, { target: { value: "Soirée vendredi 21h" } });
    fireEvent.submit(field.closest("form")!);
    expect(push).toHaveBeenCalledWith("/assistant");
    cleanup();

    render(<AssistantView initialDraft={null} initialError={null} form={form} />);
    const input = screen.getByLabelText("Que veux-tu faire ?");
    expect(input).toHaveProperty("value", "Soirée vendredi 21h");
    expect(document.activeElement).toBe(input);
    expect(ask).not.toHaveBeenCalled();
    cleanup();

    // La demande ne sert qu'une fois.
    render(<AssistantView initialDraft={null} initialError={null} form={form} />);
    expect(screen.getByLabelText("Que veux-tu faire ?")).toHaveProperty("value", "");
  });
});
