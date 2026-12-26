import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), unstable_rethrow: vi.fn() }));
vi.mock("@/app/sessions/actions/proposals-votes", () => ({ toggleVote: vi.fn() }));

import { V6Home, type HomeSession, type V6HomeProps } from "./V6Home";

const identity: V6HomeProps["identity"] = { name: "ZeyFro", avatar: null, bannerUrl: null, presentation: null, title: "Recrue", color: null, level: 3, xp: { earned: 25, needed: 100, fraction: 0.25 } };
const availability: V6HomeProps["availability"] = { count: 0, totalUsers: 0, friends: [], games: [], iAmAvailable: false };
const base: V6HomeProps = { viewerId: "me", identity, session: null, availability, boosters: null, missions: null, news: [], newsLatestAt: null };
const session: HomeSession = {
  id: "s1", name: null, when: "Ce soir", hour: "21", minute: "05", organizer: "toi", participants: 5, state: "open", decidedGame: null,
  proposals: [
    { id: "a", game: "Deep Rock Galactic", cover: "https://cdn.example/a.jpg", votes: 3, mine: true, vetoed: false },
    { id: "b", game: "Lethal Company", cover: null, votes: 2, mine: true, vetoed: false },
    { id: "c", game: "Minecraft", cover: null, votes: 0, mine: false, vetoed: true },
  ],
};
const friend = (id: string, name = id, since: string | null = "dès 20 h") => ({ id, name, avatar: null, color: "#49ddb6", since });
const html = (props: Partial<V6HomeProps> = {}) => renderToStaticMarkup(<V6Home {...base} {...props} />);
const text = (props: Partial<V6HomeProps> = {}) => html(props).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("accueil V6", () => {
  it("la barre « Que veux-tu faire ? » suit la bannière, seulement avec l'assistant", () => {
    expect(html()).not.toContain("v6-askbar");
    const page = html({ assistant: true });
    expect(page).toContain("Que veux-tu faire ?");
    expect(page.indexOf("v6-askbar")).toBeGreaterThan(page.indexOf("On joue à quoi ?"));
    expect(page.indexOf("v6-askbar")).toBeLessThan(page.indexOf("Prochaine soirée"));
  });

  it("tout est vide : aucune valeur de la maquette, aucun panneau sans donnée", () => {
    const page = text();
    for (const part of ["Personne n’est encore dispo ce soir", "Aucune soirée prévue", "Préparer une soirée", "Moi aussi", "0 joueur"]) expect(page).toContain(part);
    expect(page).not.toMatch(/Slime|Yuichiro|booster|Mission|coffre|Du nouveau|Jouer ensemble|1 clic/);
    expect(html()).not.toContain('class="v6-votes"');
  });

  it("vote ouvert : l'heure enregistrée, les vraies voix, et CHACUN de mes votes marqué", () => {
    const page = html({ session });
    expect(page).toMatch(/<b>21<\/b>h 05/);
    expect(page.match(/aria-pressed="true"/g)).toHaveLength(2);
    expect(page.match(/aria-pressed="false"/g)).toHaveLength(1);
    expect(page).toContain('src="https://cdn.example/a.jpg"');
    expect(page).toContain('href="/sessions/s1"');
    expect(text({ session })).toContain("3 jeux au vote Organisée par toi · 5 participants");
    expect(text({ session })).toContain("0 voix veto");
  });

  it("vote terminé ou soirée prévue : aucun bouton de vote", () => {
    const closed = html({ session: { ...session, state: "closed" } });
    expect(closed).not.toContain("<button");
    expect(closed).toContain("Vote terminé");
    expect(closed).toContain("Lethal Company");
    const scheduled = { ...session, name: "Les défis", state: "scheduled" as const, decidedGame: { name: "Deadlock", cover: null } };
    expect(html({ session: scheduled })).not.toContain("<button");
    expect(text({ session: scheduled })).toMatch(/Les défis\s+Soirée prévue · Organisée par toi.*Deadlock Jeu choisi/);
    expect(text({ session: scheduled })).not.toContain("Lethal Company");
  });

  it("soirée sans proposition, et une seule proposition au singulier", () => {
    expect(text({ session: { ...session, proposals: [] } })).toMatch(/Aucun jeu proposé.*Proposer un jeu/);
    expect(text({ session: { ...session, proposals: session.proposals.slice(0, 1) } })).toContain("1 jeu au vote");
  });

  it("dispos : mon entrée mène à mon profil et remplace « Moi aussi » ; ma déclaration se modifie", () => {
    const page = html({ availability: { ...availability, count: 2, friends: [friend("u2", "Melah"), friend("me", "ZeyFro", "ce soir")], iAmAvailable: true } });
    expect(page.indexOf('href="/profil" aria-label="ZeyFro')).toBeLessThan(page.indexOf('href="/potes/u2"'));
    expect(page).not.toContain("Moi aussi");
    expect(page).toContain("✓ Tu es dispo");
    expect(page).toContain("Modifier ou retirer ma dispo");
    expect(text({ availability: { ...availability, count: 1, friends: [friend("u2", "Melah", null)] } })).not.toContain("dès");
  });

  it("beaucoup de joueurs : douze cases au plus, et le nombre exact des autres", () => {
    const friends = Array.from({ length: 30 }, (_, i) => friend(`u${i}`));
    const page = html({ availability: { ...availability, count: 30, friends } });
    expect(page.match(/href="\/potes\//g)).toHaveLength(11);
    expect(page).toContain("+19");
    expect(page).toContain("30 joueurs");
  });

  it("sans « Qui joue ce soir ? » : le nombre de la semaine, aucun joueur ni lien vers la page fermée", () => {
    const page = html({ availability: { ...availability, friends: null, count: 2, totalUsers: 7 } });
    expect(page).toContain("2 membres sur 7 dispos ce soir.");
    expect(page).not.toContain("/ce-soir");
    expect(page).toContain('href="/disponibilites"');
  });

  it("boosters et missions : seulement allumés, avec les vrais nombres", () => {
    expect(text({ boosters: { count: 0, cardsPerBooster: 5, cardsAvailable: true } })).toContain("Aucun booster à ouvrir 5 cartes par booster");
    expect(text({ boosters: { count: 1, cardsPerBooster: 5, cardsAvailable: true } })).toContain("1 booster à ouvrir");
    expect(text({ boosters: { count: 2, cardsPerBooster: 5, cardsAvailable: false } })).toContain("2 boosters en réserve Les cartes arrivent bientôt.");
    const missions = (done: number, total: number, next: string | null, chestReady = false) => text({ missions: { done, total, next, chestReady } });
    expect(missions(1, 3, "Ouvrir un booster")).toMatch(/1\/3 Missions du jour Ouvrir un booster/);
    expect(missions(3, 3, null, true)).toMatch(/3\/3 Un coffre t’attend Ouvre-le pour gagner un booster/);
    expect(missions(3, 3, null)).toContain("Tout est fait, reviens demain");
    expect(missions(0, 0, null)).toContain("Missions du jour Découvre celles d’aujourd’hui");
    expect(missions(0, 0, null)).not.toContain("0/0");
  });

  it("nouveautés et « Jouer ensemble » avec les autres seulement", () => {
    expect(text({ news: [{ key: "session:1", title: "Soirée publique", text: "Soirée · Deadlock", href: "/sessions/1", isNew: true }] })).toMatch(/Du nouveau dans la Tour.*Soirée publique Nouveau · Soirée · Deadlock/);
    const games = [{ game: "Deadlock", gameId: "g1", players: [{ id: "me", name: "ZeyFro" }, { id: "u2", name: "Melah" }] }, { game: "Solo", gameId: "g2", players: [{ id: "me", name: "ZeyFro" }] }];
    const page = html({ availability: { ...availability, games } });
    expect(page).toContain('href="/jouer-maintenant?gameId=g1&amp;notifyUserIds=u2"');
    expect(page).not.toContain("gameId=g2");
  });
});

it("v6-accueil.css ne vise que des classes v6", () => {
  const css = readFileSync("src/components/v6/v6-accueil.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [...css.matchAll(/([^{}]+)\{/g)].map(([, selector]) => selector.trim()).filter((selector) => !selector.startsWith("@"));
  expect(selectors.flatMap((selector) => selector.split(/,(?![^()]*\))/)).filter((selector) => !/^\s*html\.gn-v5 \.v6-/.test(selector))).toEqual([]);
});
