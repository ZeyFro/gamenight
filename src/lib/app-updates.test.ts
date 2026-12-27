import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_UPDATES, AT_LAUNCH, getAppUpdates, launchInstant, isWhatsNewWindowEnabled, visibleAppUpdates, type AppUpdate } from "./app-updates";

afterEach(() => vi.unstubAllEnvs());
const FLAGS = ["NEW_DESIGN_ENABLED", "V6_ENABLED", "WHATS_NEW_WINDOW_ENABLED", "TCG_ENABLED", "MISSIONS_ENABLED", "SHOP_ROTATION_ENABLED", "SEASON_PASS_ENABLED", "IDEA_BOX_ENABLED",
  "POTES_FRIENDS_ENABLED", "CARD_TRADES_ENABLED", "MINI_GAMES_ENABLED", "FACTION_WAR_ENABLED", "ASSISTANT_ENABLED", "PROFILE_HIGHLIGHTS_ENABLED", "FRIEND_CARD_ENABLED", "APP_THEMES_ENABLED", "YEAR_RECAP_ENABLED"];
const light = (...on: string[]) => {
  vi.stubEnv("WHATS_NEW_LAUNCH_DATE", "2027-03-15");
  for (const name of FLAGS) vi.stubEnv(name, on.includes(name) ? "true" : "");
};
const WINDOW = FLAGS.slice(0, 3);
const OLD = new Date("2026-01-01T00:00:00Z");
const hrefs = (familiesOpen = true) => getAppUpdates(OLD, familiesOpen)?.updates[0].cards.map(({ href }) => href);

describe("interrupteur", () => {
  it("exige exactement `true` et la V6 allumée", () => {
    const on = { NEW_DESIGN_ENABLED: "true", V6_ENABLED: "true", WHATS_NEW_WINDOW_ENABLED: "true" };
    expect(isWhatsNewWindowEnabled(on)).toBe(true);
    for (const value of [undefined, "", "1", "TRUE", "false"]) expect(isWhatsNewWindowEnabled({ ...on, WHATS_NEW_WINDOW_ENABLED: value })).toBe(false);
    expect(isWhatsNewWindowEnabled({ ...on, V6_ENABLED: undefined })).toBe(false);
    expect(isWhatsNewWindowEnabled({ ...on, NEW_DESIGN_ENABLED: undefined })).toBe(false);
  });
  it("éteint : rien n'est transmis au cadre", () => {
    light("NEW_DESIGN_ENABLED", "V6_ENABLED", "TCG_ENABLED");
    expect(getAppUpdates(OLD)).toBeNull();
  });
});

describe("cartes affichées", () => {
  it("n'annonce jamais une fonction éteinte", () => {
    light(...WINDOW);
    expect(hrefs()).toEqual(["/apparence", "/profil"]);
    light(...WINDOW, "MISSIONS_ENABLED");
    expect(hrefs()).toEqual(["/apparence", "/missions", "/profil"]);
    light(...WINDOW, "SEASON_PASS_ENABLED");
    expect(hrefs()).toEqual(["/apparence", "/profil", "/pass"]);
    light(...WINDOW, "IDEA_BOX_ENABLED");
    expect(hrefs()).toEqual(["/apparence", "/profil", "/idees"]);
    light(...FLAGS);
    expect(hrefs()).toEqual(["/apparence", "/cartes", "/cartes/atelier", "/missions", "/profil/boutique", "/profil", "/pass", "/idees",
      "/cartes/echanges", "/mini-jeux", "/factions", "/assistant", "/profil#trophees", "/potes", "/apparence#themes", "/bilan"]);
  });
  it("« guerre des factions » : jamais sur un serveur aux familles fermées (#1165)", () => {
    light(...WINDOW, "FACTION_WAR_ENABLED");
    expect(hrefs()).toContain("/factions");
    expect(hrefs(false)).not.toContain("/factions");
    expect(getAppUpdates(OLD)?.updates[0].cards.map(({ href }) => href)).not.toContain("/factions");
  });
  it("une carte qui en exige deux reste cachée s'il en manque une", () => {
    light(...WINDOW, "CARD_TRADES_ENABLED", "TCG_ENABLED");
    expect(hrefs()).not.toContain("/cartes/echanges");
    light(...WINDOW, "FRIEND_CARD_ENABLED");
    expect(hrefs()).not.toContain("/potes");
  });
  it("saute une mise à jour sans carte visible et n'envoie pas l'interrupteur au navigateur", () => {
    const update = (id: string, requires?: "cards"): AppUpdate => ({ id, publishedAt: "2026-12-23T23:30:00.000Z", title: id, intro: "", cards: [{ title: "a", text: "b", href: "/", icon: "profil", requires }] });
    const views = visibleAppUpdates([update("fermee", "cards"), update("ouverte")], () => false);
    expect(views.map(({ id }) => id)).toEqual(["ouverte"]);
    expect(views[0].cards[0]).not.toHaveProperty("requires");
    // Heure de Paris : 23 h 30 UTC, c'est déjà le lendemain.
    expect(views[0]).toMatchObject({ day: "2026-12-24", dateLabel: "24 décembre 2026" });
  });
});

it("compte créé le jour de la mise à jour ou après : la fenêtre ne s'impose pas", () => {
  light(...WINDOW);
  const publishedAt = launchInstant()!;
  const day = 24 * 60 * 60 * 1000;
  expect(getAppUpdates(new Date(Date.parse(publishedAt) - day))?.newcomer).toBe(false);
  expect(getAppUpdates(new Date(publishedAt))?.newcomer).toBe(true);
  expect(getAppUpdates(new Date(Date.parse(publishedAt) + day))?.newcomer).toBe(true);
});

it("liste : identifiants et dates uniques, de la plus récente à la plus ancienne, une page par carte", () => {
  expect(new Set(APP_UPDATES.map(({ id }) => id)).size).toBe(APP_UPDATES.length);
  const dates = APP_UPDATES.map(({ publishedAt }) => publishedAt).filter((date) => date !== AT_LAUNCH);
  expect(dates.map((date) => new Date(date).toISOString())).toEqual(dates);
  expect([...new Set(dates)].sort().reverse()).toEqual(dates);
  for (const { cards } of APP_UPDATES) expect(new Set(cards.map(({ href }) => href)).size).toBe(cards.length);
});

it("chaque carte mène à une page de l'app", () => {
  // Pages livrées par #1034, #1042, #1046, #1047 et #1055, à fusionner avant d'allumer leurs interrupteurs.
  const pending = ["/idees", "/cartes/echanges", "/assistant", "/factions", "/mini-jeux"];
  const missing = APP_UPDATES.flatMap(({ cards }) => cards.map(({ href }) => href.split("#")[0])).filter((href) => !existsSync(`src/app${href}/page.tsx`));
  expect(missing.filter((href) => !pending.includes(href))).toEqual([]);
});

it("aucun appel Discord ni lecture en base", () => {
  for (const file of ["src/lib/app-updates.ts", "src/lib/app-updates-seen.ts", "src/components/v6/V6Updates.tsx"]) {
    expect(readFileSync(file, "utf8")).not.toMatch(/from "[^"]*(discord|prisma|notification)[^"]*"/i);
  }
});

it("la mise à jour du lancement porte la date du vrai lancement (« 1er » compris)", () => {
  light(...WINDOW);
  expect(getAppUpdates(OLD)?.updates[0]).toMatchObject({ id: "2026-12-v6", day: "2027-03-15", dateLabel: "15 mars 2027" });
  vi.stubEnv("WHATS_NEW_LAUNCH_DATE", "2027-02-01");
  expect(getAppUpdates(OLD)?.updates[0]).toMatchObject({ day: "2027-02-01", dateLabel: "1er février 2027" });
});

it("date de lancement inconnue ou invalide : rien n'est publié", () => {
  light(...WINDOW);
  for (const value of ["", "demain", "15/03/2027", "2027-02-30", "2027-13-01", "2027-03-15T10:00:00Z"]) {
    vi.stubEnv("WHATS_NEW_LAUNCH_DATE", value);
    expect(getAppUpdates(OLD)).toBeNull();
  }
});
