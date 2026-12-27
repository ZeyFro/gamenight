import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

import { V6Shell, type V6ShellProps } from "./V6Shell";

const props: V6ShellProps = {
  identity: { name: "Joueuse", avatar: null, level: 4 }, balance: 1234, missionsReady: false,
  features: { tower: true, cards: true, missions: true, pass: true, notifications: true, recap: true, factions: true, miniGames: true, ideas: true }, appearance: { mode: "dark", color: "#8b5cf6" }, whatsNewLatestAt: null,
  tools: <button type="button">Outils</button>, children: <p>Page</p>,
};
const render = (over: Partial<V6ShellProps> = {}) => renderToStaticMarkup(<V6Shell {...props} {...over} />);

describe("V6Shell", () => {
  beforeEach(() => { nav.pathname = "/"; });

  it("affiche l'identité, le solde et les vrais boutons, autour d'un seul <main>", () => {
    const html = render({ mainId: "contenu" });
    expect(html).toContain("<b>Joueuse</b><small>Niveau 4 · Argent</small>");
    expect(html.replace(/\s/g, " ")).toContain("<b>1 234</b> XP");
    expect(html).toContain("Outils");
    expect(html.match(/<main/g)).toHaveLength(1);
    expect(html).toMatch(/<main id="contenu" tabindex="-1"/i);
  });

  it("ne montre le point du coffre que s'il est prêt, y compris sur « Plus » au téléphone, dernier de la barre", () => {
    expect(render()).not.toContain("v6-dot");
    const html = render({ missionsReady: true });
    expect(html.match(/v6-dot/g)).toHaveLength(2);
    const bar = html.slice(html.indexOf("v6-bottom"));
    expect([...bar.matchAll(/<span>(Accueil|Soirées|Cartes|Profil|Plus|Boutique)</g)].map(([, name]) => name)).toEqual(["Accueil", "Soirées", "Cartes", "Profil", "Plus"]);
    expect(bar).toContain("Un coffre à ouvrir");
  });

  it("n'affiche ni page fermée, ni choix de serveur, ni pied de page absents", () => {
    const html = render({ features: { tower: false, cards: false, missions: false, pass: false, notifications: false, recap: false, factions: false, miniGames: false, ideas: false } });
    for (const text of ['href="/cartes"', 'href="/missions"', 'href="/tower"', "v6-server", "v6-foot"]) expect(html).not.toContain(text);
  });

  it("garde les onglets de section ; sur le profil de la maquette, seulement pour mener au Bilan", () => {
    nav.pathname = "/calendrier";
    expect(render()).toContain("Onglets : Soirées");
    nav.pathname = "/profil";
    expect(render({ features: { ...props.features, recap: false } })).not.toContain("Onglets :");
    expect(render()).toContain('href="/bilan"');
  });

  it("photo du menu : initiale si elle manque, version fixe si les animations sont réduites", () => {
    const me = (avatar: string | null) => { const html = render({ identity: { ...props.identity, avatar } }); return html.slice(html.indexOf("v6-side-me")).split("</a>")[0]; };
    expect(me(null)).toContain(">J</span>");
    const animated = decodeURIComponent(me("https://cdn.discordapp.com/avatars/1/a_2.gif"));
    expect(animated).toMatch(/<source[^>]*prefers-reduced-motion: reduce[^>]*a_2\.png/);
    expect(animated).toMatch(/<img[^>]*a_2\.gif/);
  });
});
