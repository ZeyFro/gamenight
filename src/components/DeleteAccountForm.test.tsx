// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mocks = vi.hoisted(() => ({
  deleteMyAccountAction: vi.fn(),
  reloadPage: vi.fn(),
}));
vi.mock("@/app/profil/compte/actions", () => ({ deleteMyAccountAction: mocks.deleteMyAccountAction }));
vi.mock("@/lib/page-reload", () => ({ reloadPage: mocks.reloadPage }));

import { DeleteAccountForm } from "./DeleteAccountForm";

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const DISCORD_NAME = "Alice";

const fillAndSubmit = async () => {
  const user = userEvent.setup();
  render(<DeleteAccountForm discordName={DISCORD_NAME} />);
  await user.type(screen.getByRole("textbox"), "SUPPRIMER");
  await user.click(screen.getByRole("button", { name: "Supprimer définitivement mon compte" }));
};

describe("DeleteAccountForm — bug S10 (décalage de version Next.js)", () => {
  it("affiche le message français explicite et le bouton d'actualisation quand la Server Action est obsolète", async () => {
    mocks.deleteMyAccountAction.mockRejectedValue(
      new Error('Failed to find Server Action "abc123". This request might be from an older or newer deployment.'),
    );
    await fillAndSubmit();

    await waitFor(() =>
      screen.getByText(
        "Le site a été mis à jour pendant que cette page était ouverte. Actualise la page puis réessaie — aucune suppression n’a eu lieu.",
      ),
    );
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(mocks.deleteMyAccountAction).toHaveBeenCalledTimes(1);
  });

  it("ne retente jamais la suppression automatiquement : un clic sur « Actualiser la page » ne fait que recharger", async () => {
    mocks.deleteMyAccountAction.mockRejectedValue(new Error('Failed to find Server Action "abc123".'));
    await fillAndSubmit();
    const user = userEvent.setup();
    await waitFor(() => screen.getByRole("button", { name: "Actualiser la page" }));
    await user.click(screen.getByRole("button", { name: "Actualiser la page" }));

    expect(mocks.reloadPage).toHaveBeenCalledTimes(1);
    expect(mocks.deleteMyAccountAction).toHaveBeenCalledTimes(1);
  });
});
