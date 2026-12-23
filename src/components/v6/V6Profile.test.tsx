// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// eslint-disable-next-line @next/next/no-img-element -- doublure de next/image.
vi.mock("next/image", () => ({ default: ({ src }: { src: string }) => <img data-photo={src} src={src} alt="" /> }));
// V6Home (Panel, Ring) porte aussi les votes de l’accueil (#1026) : leur action serveur n’a rien à faire ici.
vi.mock("@/app/sessions/actions/proposals-votes", () => ({ toggleVote: vi.fn() }));
import { buildIdentity } from "@/lib/identity";
import { RANKS, xpForLevel } from "@/lib/xp";
import { GRADE_ART } from "./GradeBadge";
import { V6Profile, type V6ProfileProps } from "./V6Profile";

const props = (xpLifetime: number, over: Partial<V6ProfileProps> = {}): V6ProfileProps => ({
  identity: buildIdentity({ user: { discordName: "ZeyFro", discordAvatar: null, bannerUrl: null, xpLifetime }, presentation: null, equipped: null }),
  stillBannerUrl: null, xpLifetime, showcase: [], stats: [], topGames: [], rewards: [], history: [], overview: <p>SUITE</p>, awards: <p>GAGNÉES</p>, ...over,
});
const render = (xp: number, over?: Partial<V6ProfileProps>) => renderToStaticMarkup(<V6Profile {...props(xp, over)} />).replace(/\s/g, " ");

let reduced = false;
beforeEach(() => { reduced = false; vi.stubGlobal("matchMedia", () => ({ matches: reduced, addEventListener: () => {}, removeEventListener: () => {} })); });
let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ""; });
function mount(over: Partial<V6ProfileProps>): HTMLElement {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root!.render(<V6Profile {...props(7400, over)} />));
  return host;
}
function open(tab: string, over: Partial<V6ProfileProps>): HTMLElement {
  const host = mount(over);
  const button = [...host.querySelectorAll<HTMLButtonElement>(".v6-tabs button")].find((b) => b.textContent === tab)!;
  act(() => button.click());
  expect([...host.querySelectorAll(".v6-tabs [aria-pressed=true]")].map((b) => b.textContent)).toEqual([tab]);
  return host;
}

it("garde : chaque grade de RANKS a son dessin, dans le même ordre", () => {
  expect(Object.keys(GRADE_ART)).toEqual(RANKS.map(({ name }) => name));
});

describe("montée dans la Tour", () => {
  it.each(RANKS.map((rank, index) => [rank.name, rank.minLevel, index] as const))("%s : grade en cours, suivants verrouillés, jauge au début du palier", (name, minLevel, index) => {
    const html = render(xpForLevel(minLevel));
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`aria-current="step"[^>]*>(?:(?!</li>).)*<b>${name}</b>`));
    expect(html.match(/, verrouillé/g) ?? []).toHaveLength(RANKS.length - 1 - index);
    expect(html).toContain(`--v:${Math.min(100, (index / (RANKS.length - 1)) * 100)}%`);
    expect(html.includes("Grade maximum")).toBe(index === RANKS.length - 1);
  });

  it("niveau 13 : mêmes nombres que la maquette", () => {
    const html = render(7400);
    for (const text of ['href="/profil/boutique?vue=moi"', "Niveau 13", "1 050 XP avant le 14", "10 650 XP avant Platine"]) expect(html).toContain(text);
  });
});

it("vitrine : absente quand les cartes sont fermées, invitation quand elle est vide", () => {
  expect(render(0, { showcase: null })).not.toContain("Ma vitrine");
  expect(render(0)).toContain("Choisis jusqu’à trois cartes");
});

it("profil neuf : aucun nombre invalide, la suite de l'aperçu est là", () => {
  const html = render(0);
  expect(html).not.toMatch(/NaN|Infinity|undefined/);
  expect(html).toContain("Tes jeux apparaîtront");
  expect(html).toContain("SUITE");
});

it("récompenses : obtenu, compteur réel, ou simple état sans compteur", () => {
  const reward = (id: string, unlocked: boolean, progress: { done: number; total: number } | null) => ({ id, name: id, how: "", unlocked, progress });
  const host = open("Récompenses", { rewards: [reward("a", true, null), reward("b", false, { done: 5, total: 5 }), reward("c", false, null)] });
  expect([...host.querySelectorAll(".v6-ring")].map((ring) => ring.textContent)).toEqual(["✓Obtenu", "5/5", "–Pas encore obtenu"]);
  expect(host.textContent).toContain("1 sur 3");
  expect(host.textContent).toContain("GAGNÉES");
});

it("historique : même jeu le même jour sans clé en double, joueurs et XP absents si inconnus", () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const night = { game: "Minecraft", cover: null, when: "Samedi 12 décembre" };
  const host = open("Historique", { history: [{ ...night, id: "1", players: 6, xp: 155, href: "/sessions/1" }, { ...night, id: "2", players: null, xp: null, href: null }] });
  const [first, second] = [...host.querySelectorAll(".v6-history li")];
  expect(first.textContent).toContain("6 joueurs+155 XP");
  expect(second.textContent).not.toMatch(/joueur|XP/);
  expect(host.querySelectorAll('.v6-history a[href="/sessions/1"]')).toHaveLength(1);
  expect(host.querySelector('a[href="/profil/historique"]')).not.toBeNull();
  expect(errors).not.toHaveBeenCalled();
});

describe("photo injoignable : les initiales, jamais une image cassée", () => {
  const identity = { ...props(7400).identity, avatar: "https://cdn.discordapp.com/avatars/1/a_2.gif" };
  const portrait = (host: HTMLElement) => host.querySelector(".v6-cover-portrait")!;
  it.each([false, true])("échec au chargement, animations réduites : %s", (value) => {
    reduced = value;
    const host = mount({ identity });
    const image = portrait(host).querySelector("img")!;
    act(() => { image.dispatchEvent(new Event("error")); });
    expect(portrait(host).querySelector("img")).toBeNull();
    expect(portrait(host).textContent).toBe("ZE");
  });
  it("échec avant l'hydratation, sans évènement", () => {
    const complete = vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
    const width = vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(0);
    const host = mount({ identity });
    complete.mockRestore(); width.mockRestore();
    expect(portrait(host).querySelector("img")).toBeNull();
    expect(portrait(host).textContent).toBe("ZE");
  });
});

it("avatar et bannière animés, figés seulement si le membre réduit les animations", () => {
  const gif = "https://cdn.discordapp.com/avatars/1/a_2.gif";
  const identity = buildIdentity({ user: { discordName: "Z", discordAvatar: gif, bannerUrl: "https://static.klipy.com/b.gif", xpLifetime: 0 }, presentation: null, equipped: null });
  const shown = (host: HTMLElement) => [host.querySelector("[data-photo]")?.getAttribute("data-photo"), host.querySelector(".gn-identity-banner")?.getAttribute("src")];
  expect(shown(mount({ identity, stillBannerUrl: "/fixe" }))).toEqual([gif, "https://static.klipy.com/b.gif"]);
  act(() => root!.unmount());
  reduced = true;
  expect(shown(mount({ identity, stillBannerUrl: "/fixe" }))).toEqual(["https://cdn.discordapp.com/avatars/1/a_2.png", "/fixe"]);
});

it("jaquette : l'image réelle, les initiales seulement après un échec", () => {
  const host = mount({ topGames: [{ id: "1", name: "Deep Rock", cover: "https://x/c.jpg", nights: 2 }] });
  const image = host.querySelector<HTMLImageElement>("img.v6-cover")!;
  expect(image.getAttribute("src")).toBe("https://x/c.jpg");
  act(() => { image.dispatchEvent(new Event("error")); });
  expect(host.querySelector("img.v6-cover")).toBeNull();
  expect(host.querySelector("span.v6-cover")?.textContent).toBe("DR");
});
