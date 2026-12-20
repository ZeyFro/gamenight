// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { towerRankLabel } from "@/lib/tower-ranks";
import { TowerRankBadge } from "./TowerRankBadge";

afterEach(cleanup);

it.each(["Régulier", "Irrégulier", "Ranker", "High Ranker", "Examinateur", "Gardien", "Grande Famille", "King of the Tower"] as const)("nomme le rang %s sans dépendre de la couleur", rank => {
  render(<TowerRankBadge rank={rank} />);
  const badge = screen.getByTitle(`Rang The Tower : ${towerRankLabel(rank)}`);
  expect(badge.textContent).toBe(`Rang The Tower : ${towerRankLabel(rank)}`);
  expect(badge.className).toContain("text-foreground");
  expect(badge.querySelector("[aria-hidden='true']")).toBeTruthy();
});

it.each([["Régulier", "rgb(107, 114, 128)"], ["Irrégulier", "rgb(139, 92, 246)"], ["Ranker", "rgb(245, 158, 11)"], ["High Ranker", "rgb(220, 38, 38)"]] as const)("porte la couleur décidée du grade %s sur la pastille", (rank, color) => {
  render(<TowerRankBadge rank={rank} />);
  const dot = screen.getByTitle(`Rang The Tower : ${towerRankLabel(rank)}`).querySelector<HTMLElement>("[aria-hidden='true']");
  expect(dot?.style.backgroundColor).toBe(color);
});

it("affiche « Régulier » partout, comme la valeur technique", () => {
  render(<TowerRankBadge rank="Régulier" />);
  expect(screen.getByTitle("Rang The Tower : Régulier")).toBeTruthy();
  expect(towerRankLabel("Irrégulier")).toBe("Irrégulier");
});
