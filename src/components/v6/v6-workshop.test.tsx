// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ProfileCardsScreen, WorkshopScreen, XpBoostScreen } from "@/lib/tcg/screen-reads";

vi.mock("@/app/cartes/actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
import { V6Workshop } from "./V6Workshop";

afterEach(cleanup);
const screenData: WorkshopScreen = {
  scales: [{ rarity: "RARE", fragments: 1065, recycleGain: 5, craftCost: 50 }], raritiesWithoutScale: ["MYTHIC", "SUMMIT"],
  recyclable: [], craft: [], missing: { total: 0, exclusive: 0, byRarity: [] },
};
const boost: XpBoostScreen = { scale: [], usable: [], active: null, blocker: null, dailyCap: 1, resetsAt: new Date("2026-12-24T00:00:00Z") } as unknown as XpBoostScreen;
const profile = { avatar: null, showcase: [], eligible: [] } as unknown as ProfileCardsScreen;
const props = { screen: screenData, member: { name: "Moi", discordAvatar: null }, renderedAt: new Date("2026-12-23T12:00:00Z") };
const titles = () => screen.getAllByRole("heading", { level: 2 }).map((node) => node.textContent);

it("un seul outil à la fois, les fragments toujours visibles", () => {
  const { container } = render(<V6Workshop {...props} boost={boost} profile={profile} />);
  const fragments = container.querySelector("dl[aria-label='Tes fragments']")!;
  expect(fragments.textContent).toMatch(/^Rare1\s065$/);
  expect(titles()).toEqual(["Fabriquer une carte"]);
  for (const [tool, title] of [[/^Recycler/, "Recycler tes doublons"], [/^Boost/, "Boost d'XP"], [/^Fabriquer/, "Fabriquer une carte"]] as const) {
    fireEvent.click(screen.getByRole("button", { name: tool }));
    expect(titles()).toEqual([title]);
    expect(screen.getByRole("button", { name: tool }).getAttribute("aria-pressed")).toBe("true");
    expect(fragments.isConnected).toBe(true);
  }
  fireEvent.click(screen.getByRole("button", { name: /^Ma vitrine/ }));
  expect(container.querySelector("#profil")).toBeTruthy();
});

it("usages éteints : ni boost, ni vitrine", () => {
  render(<V6Workshop {...props} boost={null} profile={null} />);
  expect(screen.getAllByRole("button").map((node) => node.querySelector("b")?.textContent)).toEqual(["Fabriquer", "Recycler"]);
});

it("jauge de recyclage : vers la prochaine fabrication, absente sans son interrupteur", () => {
  const { unmount } = render(<V6Workshop {...props} boost={null} profile={null} />);
  expect(screen.queryByRole("list", { name: "Prochaine fabrication par rareté" })).toBeNull();
  unmount();
  render(<V6Workshop {...props} boost={null} profile={null} gauge />);
  expect(screen.getByRole("list", { name: "Prochaine fabrication par rareté" }).textContent).toBe("Rare15 / 5021 fabrications prêtes");
});
