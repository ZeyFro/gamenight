// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const change = vi.hoisted(() => vi.fn());
vi.mock("@/app/jouer-maintenant/actions", () => ({
  getInstantSessionViewAction: vi.fn(async () => null),
  joinInstantSessionAction: vi.fn(),
  leaveInstantSessionAction: vi.fn(),
  toggleInstantSessionInterestAction: vi.fn(),
  endInstantSessionAction: vi.fn(),
  changeInstantSessionGameAction: change,
}));
vi.mock("@/components/tournois/TournamentGameField", () => ({
  TournamentGameField: ({ onSelectedChange }: { onSelectedChange: (game: unknown) => void }) => (
    <button type="button" onClick={() => onSelectedChange({ id: "g2", name: "Autre jeu" })}>Choisir</button>
  ),
}));

import { InstantSessionDetail } from "./InstantSessionDetail";
import { ChangeInstantSessionGameControl } from "./ChangeInstantSessionGameControl";
import type { InstantSessionViewDTO } from "@/lib/instant-sessions";

const game = { id: "g1", name: "Ancien jeu", coverUrl: null, jumpscares: null, motionSickness: null, textLanguages: null, audioLanguages: null, warningsUpdatedAt: null };
const view: InstantSessionViewDTO = {
  id: "s1", status: "ACTIVE", game, creator: { id: "u1", discordName: "Créateur", discordAvatar: null, color: "#ffffff" },
  createdAtIso: "2026-11-27T20:00:00.000Z", expiresAtIso: "2026-11-27T22:00:00.000Z", endedAtIso: null, endedReason: null,
  timeRemainingMs: 3_600_000, participants: [], viewerIsParticipant: true, viewerIsCreator: true,
  interested: [], viewerIsInterested: false, interestEnabled: false,
};

afterEach(cleanup);

describe("Jouer maintenant : l'écran suit le serveur (#1189)", () => {
  it("affiche la vue reçue après une action, sans attendre 30 s", () => {
    const props = { instantSessionId: "s1", currentUserId: "u1", localGames: [] };
    const { rerender } = render(<InstantSessionDetail {...props} initialView={view} />);
    rerender(<InstantSessionDetail {...props} initialView={{ ...view, game: { ...game, name: "Nouveau jeu" } }} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Nouveau jeu");

    rerender(<InstantSessionDetail {...props} initialView={{ ...view, status: "ENDED", endedReason: "creator_left" }} />);
    expect(screen.getByText("Soirée terminée")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Terminer la soirée" })).toBeNull();
  });

  it("un refus du changement de jeu reste affiché ; un succès referme le champ", async () => {
    const user = userEvent.setup();
    render(<ChangeInstantSessionGameControl instantSessionId="s1" localGames={[]} />);
    await user.click(screen.getByRole("button", { name: "Changer de jeu" }));
    await user.click(screen.getByRole("button", { name: "Choisir" }));

    change.mockResolvedValue({ status: "error" });
    await user.click(screen.getByRole("button", { name: "Valider" }));
    expect(await screen.findByText("Impossible de changer de jeu pour le moment.")).toBeTruthy();

    change.mockResolvedValue({ status: "success" });
    await user.click(screen.getByRole("button", { name: "Choisir" }));
    await user.click(screen.getByRole("button", { name: "Valider" }));
    expect(await screen.findByRole("button", { name: "Changer de jeu" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Valider" })).toBeNull();
  });
});
