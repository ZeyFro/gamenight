// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OnboardingFlow } from "./OnboardingFlow";
import { OnboardingPrompt } from "./OnboardingPrompt";

const mocks = vi.hoisted(() => ({ complete: vi.fn(), skip: vi.fn(), refresh: vi.fn(), push: vi.fn(), path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.path, useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }) }));
vi.mock("@/app/onboarding-actions", () => ({ completeOnboardingAction: mocks.complete, skipSteamOnboardingAction: mocks.skip }));
const empty = { steamLinked: false, steamSkipped: false, planningReady: false, guideCompleted: false };
beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); localStorage.clear(); vi.useRealTimers(); mocks.path = "/"; });
afterEach(cleanup);

describe("guide assisté : pas de validation fictive", () => {
  it("propose la vraie liaison Steam et le planning sans marquer terminé au clic Suivant", () => {
    render(<OnboardingFlow progress={empty} />);
    expect(screen.getByRole("link", { name: "Lier mon compte Steam" }).getAttribute("href")).toBe("/api/steam/link");
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(screen.getByRole("link", { name: "Renseigner mon planning" }).getAttribute("href")).toBe("/disponibilites");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("0");
    expect(mocks.complete).not.toHaveBeenCalled();
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(screen.getByRole("button", { name: "Terminer le guide" })).toHaveProperty("disabled", true);
  });
  it("reprend directement au planning si Steam est déjà lié", () => {
    render(<OnboardingFlow progress={{ ...empty, steamLinked: true }} />);
    expect(screen.getByRole("heading", { name: "Ton planning" })).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("1");
  });
  it("guide vers jeux, rôles de jeu (/profil/roles), /role et plateformes avec quatre actions au maximum", () => {
    render(<OnboardingFlow progress={{ ...empty, steamSkipped: true }} commandsChannelUrl="https://discord.com/channels/123456789012345678/234567890123456789" />);
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(screen.getByRole("heading", { name: "Jeux, rôles et plateformes" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ajouter mes jeux" }).getAttribute("href")).toBe("/bibliotheque");
    expect(screen.getByRole("link", { name: "Choisir mes jeux avec /role" }).getAttribute("href")).toBe("https://discord.com/channels/123456789012345678/234567890123456789");
    expect(screen.getByRole("link", { name: "Renseigner mes plateformes" }).getAttribute("href")).toBe("/profil/jeux#player-equipment");
    expect(screen.getByRole("link", { name: "Mes rôles de jeu" }).getAttribute("href")).toBe("/profil/roles");
    expect(screen.getByLabelText("Actions de cette étape").querySelectorAll("a")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(screen.getByRole("link", { name: "Choisir un défi dans GameNight" }).getAttribute("href")).toBe("/tower");
  });
  it("masque le raccourci Discord quand la communauté ne fournit pas de salon de commandes", () => {
    render(<OnboardingFlow progress={{ ...empty, steamSkipped: true }} />);
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(screen.queryByRole("link", { name: "Choisir mes jeux avec /role" })).toBeNull();
  });
  it("présente le premier objectif d'étage puis les parcours de jeu", () => {
    render(<OnboardingFlow progress={{ ...empty, steamSkipped: true, planningReady: true }} commandsChannelUrl="https://discord.com/channels/123456789012345678/234567890123456789" />);
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(screen.getByRole("heading", { name: "Ton premier objectif d'étage" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Choisir un défi dans GameNight" })).toBeTruthy();
    expect(screen.getByLabelText("Actions de cette étape").querySelectorAll("a")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(screen.getByRole("heading", { name: "Jouer avec le groupe" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Organiser une soirée" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Trouver une partie maintenant" })).toBeTruthy();
  });
  it("masque l’étape Tower si les défis sont désactivés pour la communauté", () => {
    render(<OnboardingFlow progress={{ ...empty, steamSkipped: true, planningReady: true }} towerAvailable={false} />);
    expect(screen.getByRole("heading", { name: "Jeux, rôles et plateformes" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(screen.getByRole("heading", { name: "Jouer avec le groupe" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Ton premier objectif d'étage" })).toBeNull();
    expect(screen.queryByText("Choisir un défi dans GameNight")).toBeNull();
    expect(screen.getByRole("button", { name: "Terminer le guide" })).toBeTruthy();
  });
  it("persiste le choix sans Steam avant de poursuivre, et montre un échec", async () => {
    mocks.skip.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(<OnboardingFlow progress={empty} />);
    fireEvent.click(screen.getByRole("button", { name: "Je n’utilise pas Steam" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(mocks.refresh).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Je n’utilise pas Steam" })).toHaveProperty("disabled", false));
    fireEvent.click(screen.getByRole("button", { name: "Je n’utilise pas Steam" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("heading", { name: "Ton planning" })).toBeTruthy();
  });
  it("un lien de MP planning sélectionne l'étape demandée", () => {
    render(<OnboardingFlow progress={empty} initialStep="planning" />);
    expect(screen.getByRole("heading", { name: "Ton planning" })).toBeTruthy();
  });
  it("la fin exige aussi l'accord de l'action serveur", async () => {
    mocks.complete.mockResolvedValue(false);
    render(<OnboardingFlow progress={{ ...empty, steamLinked: true, planningReady: true }} />);
    for (let i = 0; i < 2; i++) fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    fireEvent.click(screen.getByRole("button", { name: "Terminer le guide" }));
    await waitFor(() => expect(mocks.complete).toHaveBeenCalledTimes(1));
    expect(mocks.push).not.toHaveBeenCalled();
  });
});

describe("popup de connexion", () => {
  it("s'ouvre pour un ancien compte ayant passé le guide mais un profil incomplet", async () => {
    mocks.path = "/profil";
    render(<OnboardingPrompt userId="a" progress={{ ...empty, guideCompleted: true }} />);
    await screen.findByRole("dialog");
    expect(screen.getByRole("link", { name: "Trouver une partie maintenant" }).getAttribute("href")).toBe("/jouer-maintenant");
    expect(screen.getByRole("link", { name: "Lier Steam après ma première partie" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Renseigner mes disponibilités plus tard" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Plus tard/ }));
    expect(mocks.complete).not.toHaveBeenCalled();
    expect(Number(localStorage.getItem("gn:onboarding-snooze:a"))).toBeGreaterThan(0);
    expect(sessionStorage.length).toBe(0);
    expect(screen.getByRole("button", { name: "Compléter mon profil" })).toBeTruthy();
  });
  it("« Plus tard » masque l'écran 3 jours : toujours masqué à 2 j 23 h 59, de retour à 3 jours, tant que le profil est incomplet", async () => {
    const t0 = new Date("2026-11-28T10:00:00Z").getTime();
    localStorage.setItem("gn:onboarding-snooze:a", String(t0));
    const now = vi.spyOn(Date, "now").mockReturnValue(t0 + 3 * 86_400_000 - 60_000);
    const first = render(<OnboardingPrompt userId="a" progress={empty} />);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(screen.queryByRole("dialog")).toBeNull();
    first.unmount();
    now.mockReturnValue(t0 + 3 * 86_400_000);
    render(<OnboardingPrompt userId="a" progress={empty} />);
    await screen.findByRole("dialog");
    now.mockRestore();
  });
  it("le masquage est propre à chaque compte du navigateur et une valeur illisible ou future n'en masque aucun", async () => {
    localStorage.setItem("gn:onboarding-snooze:autre", String(Date.now()));
    localStorage.setItem("gn:onboarding-snooze:a", "later");
    render(<OnboardingPrompt userId="a" progress={empty} />);
    await screen.findByRole("dialog");
    cleanup();
    localStorage.setItem("gn:onboarding-snooze:a", String(Date.now() + 86_400_000));
    render(<OnboardingPrompt userId="a" progress={empty} />);
    await screen.findByRole("dialog");
  });
  it("sur l'accueil : l'écran automatique reste, sans bouton (A15)", async () => {
    const home = render(<OnboardingPrompt userId="a" progress={empty} />);
    await screen.findByRole("dialog");
    expect(screen.queryByRole("button", { name: "Compléter mon profil" })).toBeNull();
    home.unmount();
    mocks.path = "/classement";
    render(<OnboardingPrompt userId="b" progress={empty} />);
    expect(screen.getByRole("button", { name: "Compléter mon profil" })).toBeTruthy();
  });
  it("le bouton est dans le flux de la page : il ne recouvre rien", () => {
    mocks.path = "/bibliotheque";
    render(<OnboardingPrompt userId="b" progress={empty} />);
    const button = screen.getByRole("button", { name: "Compléter mon profil" });
    expect(`${button.className} ${button.parentElement!.className}`).not.toMatch(/\b(fixed|sticky|absolute)\b/);
  });
  it("profil complet : plus d'écran, même sans clic « Plus tard » ni stockage", () => {
    render(<OnboardingPrompt userId="b" progress={{ ...empty, steamSkipped: true, planningReady: true, guideCompleted: true }} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Compléter mon profil" })).toBeNull();
  });
  it("ne recouvre pas l'écran où la personne renseigne son planning", () => {
    mocks.path = "/disponibilites";
    render(<OnboardingPrompt userId="a" progress={empty} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("un profil entièrement terminé n'affiche plus de popup", () => {
    render(<OnboardingPrompt userId="a" progress={{ ...empty, steamSkipped: true, planningReady: true, guideCompleted: true }} />);
    expect(screen.queryByRole("button", { name: "Compléter mon profil" })).toBeNull();
  });
});
