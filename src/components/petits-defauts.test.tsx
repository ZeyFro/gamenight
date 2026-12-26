// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/potes/friends-actions", () => ({ cancelFriendRequestAction: vi.fn(), respondFriendRequestAction: vi.fn(), sendFriendRequestAction: vi.fn() }));
vi.mock("@/app/potes/favorites-actions", () => ({ addPoteFavoriteAction: vi.fn() }));
vi.mock("@/app/sessions/actions/results", () => ({ submitSessionResultsAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/wishlist" }));
import { FriendsPanel } from "./potes/FriendsPanel";
import { SessionResultsForm } from "./SessionResultsForm";
import { TabLink } from "./ui/TabLink";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("quatre petits défauts (#1206)", () => {
  it("la barre défile jusqu'à l'onglet actif", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return (this.tagName === "A" ? { left: 539, width: 100 } : { left: 0, width: 390 }) as DOMRect;
    });
    render(<nav><TabLink href="/wishlist" active layoutId="t">À acheter</TabLink></nav>);
    expect(screen.getByRole("navigation").scrollLeft).toBe(539 + 50 - 195);
  });

  it("un ami porte « Ami » sur le bouton, pas « Ajouter »", () => {
    render(<FriendsPanel incoming={[]} outgoing={[]} directory={{ query: "Me", page: 1, pageCount: 1, pageSize: 20, total: 1, hits: [{ id: "u", name: "Melah", avatar: null, discordId: "d", relation: "friend", favorite: false }] }} />);
    expect(screen.getByRole("button", { name: "Ami" })).toHaveProperty("disabled", true);
    expect(screen.queryByRole("button", { name: "Ajouter" })).toBeNull();
  });

  it.each([true, false])("chaque case de présence porte le nom du joueur (coop : %s)", (isCoop) => {
    render(<SessionResultsForm sessionId="s" isCoop={isCoop} participants={[{ id: "a", discordName: "Melah", discordAvatar: null }, { id: "b", discordName: "Pote", discordAvatar: null }]} />);
    expect(screen.getByRole("checkbox", { name: "Melah : présent" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Pote : présent" })).toBeTruthy();
  });

  it("les liens de /joueurs ne sont plus tassés à côté du titre", () => {
    expect(readFileSync("src/app/joueurs/page.tsx", "utf8")).toContain('className="flex shrink-0 flex-col gap-1 sm:items-end"');
  });
});
