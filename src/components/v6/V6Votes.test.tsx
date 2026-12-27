// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ toggleVote: vi.fn(), refresh: vi.fn(), error: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }), unstable_rethrow: () => {} }));
vi.mock("@/app/sessions/actions/proposals-votes", () => ({ toggleVote: mocks.toggleVote }));
vi.mock("sonner", () => ({ toast: { error: mocks.error } }));

import { RATE_LIMIT_ERROR_KEY, RATE_LIMIT_MESSAGE } from "@/lib/rate-limit";
import { V6Votes, type HomeProposal } from "./V6Votes";

const proposals: HomeProposal[] = [
  { id: "a", game: "Deadlock", cover: null, votes: 3, mine: true, vetoed: false },
  { id: "b", game: "Minecraft", cover: null, votes: 1, mine: false, vetoed: false },
];
const row = (name: string) => screen.getByRole("button", { name: new RegExp(name) });
beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

it("vote en cours : chiffre immédiat, second clic ignoré, puis l'écran reprend l'état du serveur", async () => {
  let done!: (value: { ok: boolean }) => void;
  mocks.toggleVote.mockReturnValue(new Promise((resolve) => { done = resolve; }));
  render(<V6Votes proposals={proposals} open />);
  await act(async () => { fireEvent.click(row("Minecraft")); });
  expect(row("Minecraft").getAttribute("aria-pressed")).toBe("true");
  expect(row("Minecraft").textContent).toContain("2 voix");
  // Plusieurs votes permis : le premier reste.
  expect(row("Deadlock").getAttribute("aria-pressed")).toBe("true");
  await act(async () => { fireEvent.click(row("Deadlock")); });
  expect(mocks.toggleVote).toHaveBeenCalledTimes(1);
  expect((mocks.toggleVote.mock.calls[0][0] as FormData).get("proposalId")).toBe("b");
  expect((mocks.toggleVote.mock.calls[0][0] as FormData).get("voted")).toMatch(/^(true|false)$/);
  await act(async () => { done({ ok: true }); });
  expect(mocks.refresh).toHaveBeenCalledTimes(1);
  expect(mocks.error).not.toHaveBeenCalled();
});

it("refus ou panne : message affiché et vote défait", async () => {
  render(<V6Votes proposals={proposals} open />);
  mocks.toggleVote.mockResolvedValueOnce({ ok: false, error: RATE_LIMIT_ERROR_KEY });
  await act(async () => { fireEvent.click(row("Minecraft")); });
  expect(mocks.error).toHaveBeenLastCalledWith(RATE_LIMIT_MESSAGE);
  expect(row("Minecraft").getAttribute("aria-pressed")).toBe("false");
  mocks.toggleVote.mockRejectedValueOnce(new Error("réseau"));
  await act(async () => { fireEvent.click(row("Minecraft")); });
  expect(mocks.error).toHaveBeenLastCalledWith("Ton vote n’a pas été enregistré. Réessaie.");
  // Hors ligne, rafraîchir ferait perdre la page : une seule relecture, celle du refus.
  expect(mocks.refresh).toHaveBeenCalledTimes(1);
  expect(row("Minecraft").textContent).toContain("1 voix");
});

it("une jaquette qui ne se charge pas laisse les initiales", () => {
  const { container } = render(<V6Votes proposals={[{ ...proposals[0], cover: "https://cdn.example/404.jpg" }]} open={false} />);
  expect(screen.queryByRole("button")).toBeNull();
  // jsdom ne charge aucune image : `complete` y est déjà vrai pour une image cassée.
  const image = container.querySelector("img");
  if (image) fireEvent.error(image);
  expect(container.querySelector("img")).toBeNull();
  expect(container.querySelector(".v6-cover")!.textContent).toBe("D");
});
