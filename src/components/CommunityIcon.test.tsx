// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/app/serveurs/actions", () => ({ changeCommunityAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));

import { CommunityIcon } from "./CommunitySwitcher";

afterEach(cleanup);

/**
 * Audit visuel du 23/11/2026 (A07) : au premier chargement, l'en-tête montrait l'icône cassée du navigateur (URL Discord
 * périmée ou image lente) avant de basculer sur la lettre du serveur. L'initiale est maintenant dessinée d'emblée et
 * l'image ne devient visible qu'après son chargement réussi.
 */
describe("(A07) icône du serveur", () => {
  const src = "https://cdn.discordapp.com/icons/123/abc.png?size=64";

  it("affiche l'initiale tant que l'image n'a pas chargé, sans image cassée visible", () => {
    const { container } = render(<CommunityIcon src={src} name="The Tower" />);
    expect(screen.getByTestId("community-icon-fallback").textContent).toBe("T");
    const image = container.querySelector("img");
    expect(image).not.toBeNull();
    expect(image?.className).toContain("opacity-0");
    expect(image?.className).not.toContain("opacity-100");
  });

  it("montre l'image une fois chargée", async () => {
    const { container } = render(<CommunityIcon src={src} name="The Tower" />);
    fireEvent.load(container.querySelector("img")!);
    await waitFor(() => expect(container.querySelector("img")?.className).toContain("opacity-100"));
    expect(screen.getByTestId("community-icon-fallback").textContent).toBe("T");
  });

  it("sur erreur de chargement, garde l'initiale et retire l'image", () => {
    const { container } = render(<CommunityIcon src={src} name="The Tower" />);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByTestId("community-icon-fallback").textContent).toBe("T");
  });

  it("sans icône connue, affiche directement l'initiale et aucune image", () => {
    const { container } = render(<CommunityIcon src={null} name="GameNight" />);
    expect(screen.getByTestId("community-icon-fallback").textContent).toBe("G");
    expect(container.querySelector("img")).toBeNull();
  });
});
