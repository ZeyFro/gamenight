// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

/**
 * Non-régression mobile (360–390 px) : un nom de jeu, de soirée ou un pseudo très long ne doit jamais élargir
 * la page. jsdom ne calcule aucune mise en page : on vérifie donc les classes qui bornent chaque champ et chaque
 * ligne à la largeur disponible (mesure navigateur faite à part : `scrollWidth` 360/390 sur /potes, /equipes,
 * /profil/parametres).
 */
vi.mock("@/app/potes/favorites-actions", () => ({ addPoteFavoriteAction: vi.fn(), removePoteFavoriteAction: vi.fn() }));
vi.mock("@/app/potes/friends-actions", () => ({ cancelFriendRequestAction: vi.fn(), respondFriendRequestAction: vi.fn(), sendFriendRequestAction: vi.fn() }));
vi.mock("@/app/potes/invite-actions", () => ({ quickInvitePoteAction: vi.fn() }));
vi.mock("@/app/profil/game-level-actions", () => ({ removeGameLevelAction: vi.fn(), setGameLevelAction: vi.fn() }));
const LONG_GAME = `Warhammer 40,000: Dawn of War – Definitive Edition ${"Ultimate Collector Bundle ".repeat(6)}(Remastered)`;
const LONG_NAME = "Xx_DarkLordOfTheNightGamerSansAucunEspace_xX";
vi.mock("@/lib/game-levels", () => ({
  listOwnGameLevels: vi.fn(async () => [{ gameId: "g-long", gameName: LONG_GAME, level: "INTERMEDIAIRE" }]),
  listGameLevelChoices: vi.fn(async () => ({ choices: [{ id: "g-long", name: LONG_GAME }], total: 1 })),
}));

import { PotesFilterForm } from "./PotesFilterForm";
import { FavoritesPanel } from "./FavoritesPanel";
import { FriendsPanel } from "./FriendsPanel";
import { GamePicker } from "@/app/equipes/GamePicker";
import { GameLevelsSettings } from "@/components/GameLevelsSettings";
import { PodiumSpot } from "@/components/PodiumSpot";
import { rankForLevel } from "@/lib/xp";
import type { ScoreboardEntry } from "@/lib/scoreboard";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

function classes(element: Element | null): string[] {
  return (element?.getAttribute("class") ?? "").split(/\s+/);
}

/** Un `<select>` ne dépasse jamais son conteneur et coupe le texte par « … ». */
function expectBoundedSelect(select: HTMLElement) {
  expect(classes(select)).toEqual(expect.arrayContaining(["w-full", "min-w-0", "max-w-full", "truncate"]));
}

/** Chaque ancêtre flex/grid jusqu'à `stop` accepte de rétrécir (sinon la largeur du texte remonte). */
function expectShrinkableAncestors(element: HTMLElement, stop: HTMLElement) {
  for (let node = element.parentElement; node && node !== stop.parentElement; node = node.parentElement) {
    const list = classes(node);
    if (list.includes("flex") || list.includes("grid")) expect(list, node.outerHTML.slice(0, 120)).toContain("min-w-0");
  }
}

const futureDate = () => new Date(Date.now() + 86_400_000);

describe("anti-débordement mobile", () => {
  it("/potes : le menu « Jeu » reste à la largeur disponible avec un nom de jeu très long", () => {
    const { container } = render(
      <PotesFilterForm
        levelsEnabled
        importedRanksEnabled
        matchingEnabled
        gameQuery=""
        levelGames={[{ id: "g-long", name: LONG_GAME }, { id: "g-court", name: "Valheim" }]}
        levelFilter={{ gameId: "g-long" }}
        rankFilter=""
        matchingFilter={{}}
        interestTags={[{ id: "t1", name: LONG_GAME }]}
        levelFilterInvalid={false}
        matchingFilterInvalid={false}
      />,
    );
    const form = container.querySelector("form") as HTMLElement;
    const gameSelect = screen.getByRole("combobox", { name: /^Jeu/ });
    expect(within(gameSelect).getByRole("option", { name: LONG_GAME })).toBeTruthy();
    expectBoundedSelect(gameSelect);
    expect(classes(gameSelect.closest("label"))).toEqual(expect.arrayContaining(["min-w-0", "max-w-full", "grid-cols-1"]));
    expect(classes(form)).toContain("min-w-0");
    for (const select of container.querySelectorAll("select")) expectBoundedSelect(select as HTMLElement);
    for (const label of container.querySelectorAll("label")) expect(classes(label)).toEqual(expect.arrayContaining(["min-w-0", "max-w-full"]));
  });

  it("/potes : favoris et invitation rapide bornés (pseudo et nom de soirée très longs)", () => {
    const { container } = render(
      <FavoritesPanel
        favorites={[{ id: "u1", name: LONG_NAME, avatar: null }]}
        sessions={[{ id: "s1", name: `Soirée ${LONG_GAME}`, date: futureDate() }]}
      />,
    );
    const list = screen.getByRole("list", { name: "Mes favoris" });
    expect(classes(list)).toEqual(expect.arrayContaining(["grid-cols-1", "min-w-0"]));
    const name = screen.getByRole("link", { name: LONG_NAME });
    expect(classes(name)).toEqual(expect.arrayContaining(["min-w-0", "truncate"]));
    expectShrinkableAncestors(name, list);
    const select = screen.getByRole("combobox", { name: "Soirée à laquelle inviter" });
    expect(classes(select)).toEqual(expect.arrayContaining(["min-w-0", "max-w-full", "truncate"]));
    expectShrinkableAncestors(select, list);
    expect(container.querySelector("li")).toBeTruthy();
  });

  it("/potes : propose une création préremplie au favori quand aucune soirée n’est ouverte", () => {
    render(<FavoritesPanel favorites={[{ id: "favorite-1", name: "Melah", avatar: null }]} sessions={[]} />);
    const link = screen.getByRole("link", { name: "Créer une soirée pour pouvoir inviter" });
    expect(link.getAttribute("href")).toBe("/sessions?notifyUserId=favorite-1#nouvelle-soiree");
  });

  it("/potes : demandes d'ami et recherche bornées avec un pseudo très long", () => {
    const row = { id: "r1", userId: "u2", name: LONG_NAME, avatar: null, createdAt: futureDate() };
    render(
      <FriendsPanel
        incoming={[row]}
        outgoing={[{ ...row, id: "r2", userId: "u3" }]}
        directory={{ query: "Dark", page: 1, pageCount: 1, pageSize: 20, total: 1, hits: [{ id: "u4", name: LONG_NAME, avatar: null, discordId: "u4-discord", relation: "none", favorite: false }] }}
      />,
    );
    for (const label of ["Demandes d’ami reçues", "Demandes d’ami envoyées", "Membres du serveur"]) {
      const list = screen.getByRole("list", { name: label });
      expect(classes(list)).toEqual(expect.arrayContaining(["grid-cols-1", "min-w-0"]));
      const name = within(list).getByText(LONG_NAME);
      expect(classes(name)).toEqual(expect.arrayContaining(["min-w-0", "truncate"]));
      expectShrinkableAncestors(name, list);
    }
  });

  it("/potes : n’affiche pas l’action qui ne persisterait pas quand les favoris sont désactivés", () => {
    const directory = { query: "Melah", page: 1, pageCount: 1, pageSize: 20, total: 1, hits: [{ id: "u4", name: "Melah", avatar: null, discordId: "u4-discord", relation: "none" as const, favorite: false }] };
    const { rerender } = render(<FriendsPanel incoming={[]} outgoing={[]} directory={directory} />);
    expect(screen.queryByRole("button", { name: "Ajouter Melah aux favoris" })).toBeNull();
    rerender(<FriendsPanel incoming={[]} outgoing={[]} directory={directory} favoritesEnabled />);
    expect(screen.getByRole("button", { name: "Ajouter Melah aux favoris" })).toBeTruthy();
  });

  it("/equipes : le sélecteur de jeu de « Lancer une aventure » reste borné", () => {
    const { container } = render(<GamePicker games={[{ id: "g-long", name: LONG_GAME }]} />);
    const select = screen.getByRole("combobox", { name: "Jeu" });
    expect(within(select).getByRole("option", { name: LONG_GAME })).toBeTruthy();
    expectBoundedSelect(select);
    expect(classes(container.firstElementChild)).toEqual(expect.arrayContaining(["min-w-0", "grid-cols-1"]));
  });

  it("/profil/parametres : le menu « Jeu » des niveaux de jeu reste borné", async () => {
    vi.stubEnv("GAME_LEVELS_ENABLED", "true");
    const { container } = render(await GameLevelsSettings({ userId: "u1" }) as React.ReactElement);
    const select = screen.getByRole("combobox", { name: /^Jeu/ });
    expect(within(select).getByRole("option", { name: LONG_GAME })).toBeTruthy();
    expectBoundedSelect(select);
    const form = select.closest("form") as HTMLElement;
    expect(classes(form)).toEqual(expect.arrayContaining(["min-w-0", "grid-cols-1"]));
    expectShrinkableAncestors(select, form);
    const declared = container.querySelector("li > span");
    expect(declared?.textContent).toContain(LONG_GAME);
    expect(classes(declared)).toEqual(expect.arrayContaining(["min-w-0", "break-words"]));
  });

  it("accueil et /classement : une marche du podium rétrécit avec un pseudo très long", () => {
    const entry = { userId: "u1", discordName: LONG_NAME, discordAvatar: null, color: "#a855f7", level: 11, rank: rankForLevel(11), towerRank: null, title: "", periodXp: 120 } as unknown as ScoreboardEntry;
    const { container } = render(<PodiumSpot entry={entry} place={1} />);
    expect(classes(container.firstElementChild)).toEqual(expect.arrayContaining(["flex-1", "min-w-0"]));
    expect(classes(screen.getByText(LONG_NAME))).toContain("truncate");
  });
});
