// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  HomeAvailabilityBlock,
  HomeLevelBadge,
  HomeTonightBlock,
  HomeUpcomingSessionBlock,
  HomeTowerBlock,
  HomeWhatsNewBlock,
  type HomeTowerChallenge,
  type HomeWhatsNewItem,
} from "@/components/app/HomeBlocks";

afterEach(cleanup);

const inHours = (hours: number) => new Date(Date.now() + hours * 3600_000);
const hrefOf = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

const challenge = (overrides: Partial<HomeTowerChallenge> = {}): HomeTowerChallenge => ({
  title: "Finir un niveau sans mourir",
  instructions: "Termine le niveau trois sans perdre une vie.",
  rewardFloors: 1,
  expiresAt: inHours(24),
  statusLabel: "À réaliser",
  expired: false,
  measureKind: null,
  proofCode: "ABCD-1234",
  allowsPastProof: false,
  ...overrides,
});

describe("bloc « Ce soir »", () => {
  it("sans soirée : état vide et bouton « Lancer maintenant » vers Jouer maintenant", () => {
    render(<HomeTonightBlock next={null} />);
    expect(screen.getByRole("heading", { name: "Ce soir" })).toBeTruthy();
    expect(hrefOf("Lancer maintenant")).toBe("/jouer-maintenant");
  });

  it("avec une soirée : lien vers la soirée, jeu décidé et statut", () => {
    render(<HomeTonightBlock next={{ id: "s1", date: inHours(5), status: "SCHEDULED", gameName: "Catan", proposalCount: 2 }} />);
    expect(screen.queryByText("Lancer maintenant")).toBeNull();
    expect(screen.getByText("Catan")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/sessions/s1");
  });

  it("jeu pas encore décidé : compte les propositions au bon pluriel", () => {
    render(<HomeTonightBlock next={{ id: "s2", date: inHours(5), status: "VOTING", gameName: null, proposalCount: 1 }} />);
    expect(screen.getByText("1 proposition")).toBeTruthy();
  });
});

describe("bloc « Prochaine soirée »", () => {
  it("montre demain séparément de « Ce soir »", () => {
    render(<HomeUpcomingSessionBlock next={{ id: "tomorrow", date: new Date("2026-12-15T20:00:00Z"), status: "SCHEDULED", gameName: "Among Us", proposalCount: 2 }} />);
    expect(screen.getByRole("heading", { name: "Prochaine soirée" })).toBeTruthy();
    expect(screen.getByText("Among Us")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/sessions/tomorrow");
    expect(screen.queryByRole("heading", { name: "Ce soir" })).toBeNull();
  });
});

describe("bloc « Qui est dispo ce soir »", () => {
  it("« Qui joue ce soir ? » ouverte : joueurs par jeu et bouton vers /ce-soir", () => {
    render(
      <HomeAvailabilityBlock
        availability={{ mode: "tonight", players: [{ game: "Catan", gameId: "game-catan", players: [{ id: "ana", name: "Ana" }, { id: "bob", name: "Bob" }] }], iAmAvailable: false }}
        viewerId="viewer"
      />
    );
    expect(screen.getByText("Catan")).toBeTruthy();
    expect(screen.getByText(/Ana, Bob/)).toBeTruthy();
    expect(hrefOf("Je suis dispo")).toBe("/ce-soir");
    expect(hrefOf("Jouer ensemble")).toBe("/jouer-maintenant?gameId=game-catan&notifyUserIds=ana%2Cbob");
  });

  it("déjà dispo : le bouton propose de modifier", () => {
    render(<HomeAvailabilityBlock availability={{ mode: "tonight", players: [{ game: "Catan", gameId: "game-catan", players: [{ id: "viewer", name: "Moi" }] }], iAmAvailable: true }} viewerId="viewer" />);
    expect(hrefOf("Modifier ma dispo")).toBe("/ce-soir");
  });

  it("ne propose pas à la personne de se prévenir elle-même", () => {
    render(<HomeAvailabilityBlock availability={{ mode: "tonight", players: [{ game: "Catan", gameId: "game-catan", players: [{ id: "ana", name: "Ana" }, { id: "bob", name: "Bob" }] }], iAmAvailable: true }} viewerId="ana" />);
    expect(hrefOf("Jouer ensemble")).toBe("/jouer-maintenant?gameId=game-catan&notifyUserIds=bob");
  });

  it("personne : message vide", () => {
    render(<HomeAvailabilityBlock availability={{ mode: "tonight", players: [], iAmAvailable: false }} />);
    expect(screen.getByText("Personne ne s’est encore déclaré dispo ce soir.")).toBeTruthy();
  });

  it("sans « Qui joue ce soir ? » : compte du jour dans les dispos de la semaine", () => {
    render(<HomeAvailabilityBlock availability={{ mode: "week", availableCount: 1, totalUsers: 4 }} />);
    expect(screen.getByText("1 membre sur 4 dispo ce soir.")).toBeTruthy();
    expect(hrefOf("Je suis dispo")).toBe("/disponibilites");
  });

  it("pluriel du compte", () => {
    render(<HomeAvailabilityBlock availability={{ mode: "week", availableCount: 3, totalUsers: 4 }} />);
    expect(screen.getByText("3 membres sur 4 dispos ce soir.")).toBeTruthy();
  });
});

describe("bloc « Mon défi Tower »", () => {
  it("sans défi : « Tirer mon défi » renvoie vers la page Tower", () => {
    render(<HomeTowerBlock tower={{ state: "NONE" }} />);
    expect(hrefOf("Tirer mon défi")).toBe("/tower");
  });

  it("défi en cours : titre, preuve attendue (règle et code) et lien vers Tower", () => {
    render(<HomeTowerBlock tower={{ state: "CURRENT", challenge: challenge() }} />);
    expect(screen.getByText("Finir un niveau sans mourir")).toBeTruthy();
    expect(screen.getByText(/Preuve postérieure à l'attribution/)).toBeTruthy();
    expect(screen.getByText(/ABCD-1234/)).toBeTruthy();
    expect(hrefOf("Voir mon défi")).toBe("/tower");
  });

  it("preuve ancienne acceptée : pas de code de preuve", () => {
    render(<HomeTowerBlock tower={{ state: "CURRENT", challenge: challenge({ allowsPastProof: true }) }} />);
    expect(screen.getByText(/Preuve ancienne acceptée/)).toBeTruthy();
    expect(screen.queryByText(/ABCD-1234/)).toBeNull();
  });

  it("défi expiré : on propose d'en tirer un autre", () => {
    render(<HomeTowerBlock tower={{ state: "CURRENT", challenge: challenge({ expired: true, statusLabel: "Expiré", expiresAt: inHours(-2) }) }} />);
    expect(hrefOf("Tirer mon défi")).toBe("/tower");
  });

  it("défis non activés : message sans bouton de tirage", () => {
    render(<HomeTowerBlock tower={{ state: "UNAVAILABLE" }} />);
    expect(screen.queryByText("Tirer mon défi")).toBeNull();
    expect(screen.getByText(/pas encore activés/)).toBeTruthy();
  });
});

describe("bloc « Mon niveau »", () => {
  it("affiche « Niveau <n> · <palier> »", () => {
    render(<HomeLevelBadge level={3} />);
    expect(screen.getByText("Niveau 3 · Bronze")).toBeTruthy();
  });
});

const NOW = new Date("2026-12-18T12:00:00.000Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000).toISOString();

describe("bloc « Ça bouge sur The Tower »", () => {
  const item = (overrides: Partial<HomeWhatsNewItem> = {}): HomeWhatsNewItem => ({
    type: "session",
    id: "x1",
    title: "Soirée publique",
    subtitle: "Catan",
    href: "/sessions/x1",
    date: hoursAgo(100),
    ...overrides,
  });

  it("aucune nouveauté : le bloc ne s'affiche pas du tout", () => {
    render(<HomeWhatsNewBlock items={[]} now={NOW.toISOString()} />);
    expect(screen.queryByRole("heading", { name: "Ça bouge sur The Tower" })).toBeNull();
  });

  it("affiche chaque nouveauté dans l'ordre reçu, avec son type et son lien", () => {
    render(
      <HomeWhatsNewBlock
        now={NOW.toISOString()}
        items={[
          item({ type: "session", id: "s1", title: "Soirée publique", href: "/sessions/s1" }),
          item({ type: "project", id: "p1", title: "Projet retro gaming", href: "/projets/p1" }),
          item({ type: "classified", id: "c1", title: "Ana cherche des joueurs", href: "/joueurs" }),
          item({ type: "team", id: "t1", title: "Les Gobelins", href: "/equipes" }),
        ]}
      />
    );
    expect(screen.getByRole("heading", { name: "Ça bouge sur The Tower" })).toBeTruthy();
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/sessions/s1", "/projets/p1", "/joueurs", "/equipes"]);
    expect(screen.getByText("Soirée")).toBeTruthy();
    expect(screen.getByText("Projet")).toBeTruthy();
    expect(screen.getByText("Joueur")).toBeTruthy();
    expect(screen.getByText("Famille")).toBeTruthy();
  });

  it("badge « Nouveau » à 47 h, absent à 49 h", () => {
    render(
      <HomeWhatsNewBlock
        now={NOW.toISOString()}
        items={[item({ id: "a", date: hoursAgo(47) }), item({ id: "b", date: hoursAgo(49) })]}
      />
    );
    expect(screen.getAllByText("Nouveau")).toHaveLength(1);
  });

  it("affiche la date de chaque élément (relative sous 24 h, absolue en Europe/Paris ensuite)", () => {
    render(
      <HomeWhatsNewBlock
        now={NOW.toISOString()}
        items={[item({ id: "a", date: hoursAgo(3) }), item({ id: "b", date: "2026-12-16T13:05:00.000Z" })]}
      />
    );
    expect(screen.getByText("il y a 3 h")).toBeTruthy();
    expect(screen.getByText("16 déc., 14:05")).toBeTruthy();
  });
});

it("A31 : l’accueil montre le planning sans inventer de jeu", () => {
  render(<HomeAvailabilityBlock availability={{ mode: "tonight", players: [], planned: [{ id: "p", discordName: "Alice" }], iAmAvailable: false }} />);
  expect(screen.getByText("Planning · Alice")).toBeTruthy();
  expect(screen.queryByText(/Personne ne s’est encore déclaré/)).toBeNull();
  expect(screen.queryByText("Jouer ensemble")).toBeNull();
});
