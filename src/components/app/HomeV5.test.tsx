import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HomeV5, type HomeV5Props } from "./HomeV5";

const identity: HomeV5Props["identity"] = { name: "ZeyFro", avatar: null, bannerUrl: null, presentation: null, title: "Recrue", color: null, level: 3, xp: { earned: 25, needed: 100, fraction: 0.25 } };
const base: HomeV5Props = {
  viewerId: "me", tonight: null, upcoming: null, details: null, people: [], identity, boosters: null, cardsAvailable: true,
  availability: { mode: "tonight", players: [], iAmAvailable: false },
};
const html = (props: Partial<HomeV5Props> = {}) => renderToStaticMarkup(<HomeV5 {...base} {...props} />);
const text = (props: Partial<HomeV5Props> = {}) => html(props).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const session = { id: "s1", date: new Date(Date.UTC(2030, 0, 5, 21, 5)), status: "SCHEDULED" as const, gameName: "Deadlock", proposalCount: 1 };

describe("accueil V5.2", () => {
  it("états vides : aucune soirée, personne de dispo, jamais de joueur inventé ni de bloc « En ligne »", () => {
    const page = text();
    expect(page).toContain("Aucune soirée prévue");
    expect(page).toContain("Personne ne s’est encore déclaré dispo");
    expect(page).not.toMatch(/En ligne|Nox|Léo|Mina/);
    expect(html()).toContain('href="/jouer-maintenant"');
  });

  it("affiche la soirée de ce soir avec son heure stockée, son organisateur et ses participants", () => {
    const page = text({ tonight: session, details: { name: "Les défis", organizer: "Melah", mine: false, participants: 4 } });
    for (const part of ["Ce soir", "Les défis", "Deadlock", "Organisée par Melah · 4 participants"]) expect(page).toContain(part);
    expect(page).toMatch(/21\s*h 05/);
    expect(html({ tonight: session })).toContain('href="/sessions/s1"');
  });

  it("une soirée plus lointaine n'est pas annoncée pour ce soir et ne prend pas le bouton de l'image", () => {
    const page = html({ upcoming: session });
    expect(page).not.toContain('class="gn-pill">Ce soir');
    expect(page).toContain("Jouer maintenant");
  });

  it("liste les dispos avec un lien vers leur profil et propose de jouer avec les autres seulement", () => {
    const page = html({
      people: [{ id: "me", name: "ZeyFro", avatar: null, color: "#ffffff" }, { id: "u2", name: "Melah", avatar: null, color: "#ffffff" }],
      availability: { mode: "tonight", iAmAvailable: true, players: [{ game: "Deadlock", gameId: "g1", players: [{ id: "me", name: "ZeyFro" }, { id: "u2", name: "Melah" }] }] },
    });
    expect(page).toContain('href="/potes/u2"');
    expect(page).not.toContain('href="/potes/me"');
    expect(page).toContain("2 joueurs");
    expect(page).toContain("✓ Dispo · Modifier");
    expect(page).toContain("Jouer ensemble");
  });

  it("le booster n'apparaît que si les cartes sont allumées", () => {
    expect(text()).not.toContain("Booster de la Tour");
    expect(text({ boosters: 0 })).toContain("Aucun booster en réserve");
    expect(text({ boosters: 2 })).toContain("2 boosters à ouvrir");
    expect(text({ boosters: 2, cardsAvailable: false })).toContain("2 boosters en réserve. Les cartes arrivent bientôt.");
  });

  it("montre le niveau et l'XP réels", () => {
    expect(text()).toContain("Niveau 3 · Bronze");
    expect(text()).toContain("25 / 100 XP · 25 %");
  });
});
