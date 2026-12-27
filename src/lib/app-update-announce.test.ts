import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_UPDATES, openAppUpdates } from "./app-updates";
import { buildAppUpdateEmbed, currentAppUpdateAnnouncement, isAppUpdateAnnounceEnabled, missingBotSettings } from "./app-update-announce";
import { evaluateDeliveryPolicy } from "./notification-kinds";

const FEATURES = ["TCG_ENABLED", "MISSIONS_ENABLED", "SHOP_ROTATION_ENABLED", "SEASON_PASS_ENABLED", "IDEA_BOX_ENABLED"];
const setup = (on: string[], host = "gamenight.example") => {
  vi.stubEnv("WHATS_NEW_LAUNCH_DATE", "2027-01-01"); // date du lancement (#1102) : sans elle, rien à annoncer
  for (const name of FEATURES) vi.stubEnv(name, on.includes(name) ? "true" : "");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", host);
};
const current = () => {
  const value = currentAppUpdateAnnouncement();
  if (typeof value === "string") throw new Error(value);
  return value;
};
afterEach(() => vi.unstubAllEnvs());

describe("interrupteur et bot", () => {
  it("exige exactement `true` et la V6", () => {
    const on = { APP_UPDATE_ANNOUNCE_ENABLED: "true", V6_ENABLED: "true", NEW_DESIGN_ENABLED: "true" };
    expect(isAppUpdateAnnounceEnabled(on)).toBe(true);
    for (const value of [undefined, "", "1", "TRUE"]) expect(isAppUpdateAnnounceEnabled({ ...on, APP_UPDATE_ANNOUNCE_ENABLED: value })).toBe(false);
    expect(isAppUpdateAnnounceEnabled({ ...on, V6_ENABLED: undefined })).toBe(false);
  });
  it("nomme les réglages manquants du bot", () => {
    expect(missingBotSettings({})).toEqual(["NOTIFICATION_EXECUTOR_ENABLED", "DISCORD_BOT_SESSION_ANNOUNCE_ENABLED", "DISCORD_BOT_TOKEN"]);
    expect(missingBotSettings({ NOTIFICATION_EXECUTOR_ENABLED: "true", DISCORD_BOT_SESSION_ANNOUNCE_ENABLED: "true", DISCORD_BOT_TOKEN: "x" })).toEqual([]);
  });
  it("le type d'événement est un moment marquant, refusé en MP", () => {
    expect(evaluateDeliveryPolicy({ eventType: "COMMUNITY_SYSTEM_ANNOUNCE", channel: "DISCORD_CHANNEL" }).allowed).toBe(true);
    expect(evaluateDeliveryPolicy({ eventType: "COMMUNITY_SYSTEM_ANNOUNCE", channel: "DISCORD_DM" }).allowed).toBe(false);
  });
});

describe("message", () => {
  it("texte exact, tout allumé", () => {
    setup(FEATURES);
    expect(current().embed.title).toBe("GameNight fait peau neuve");
    const { dateLabel } = openAppUpdates()[0]; // la date change avec le texte du lancement (#1164)
    expect(dateLabel).toMatch(/^(1er|\d{1,2}) \p{L}+ 20\d\d$/u);
    expect(current().embed.description).toBe(`Mise à jour du ${dateLabel}

• **Ton ambiance** : Passe en clair ou en sombre et choisis ta couleur.
• **Cartes et boosters** : Participe aux soirées, ouvre tes boosters et remplis ton album.
• **L’atelier** : Recycle tes doublons pour fabriquer une carte qui te manque.
• **Les missions** : Relève tes objectifs du jour et de la semaine.
• **La boutique de la semaine** : Essaie les objets du moment sur ton profil avant de les acheter.
• **Ton nouveau profil** : Ton grade, tes récompenses et tes soirées au même endroit.
• **Le pass de saison** : Gagne des points et récupère tes récompenses palier par palier.
• **La boîte à idées** : Propose tes idées et soutiens celles des autres.

Ouvre GameNight : https://gamenight.example/`);
  });
  it("n'annonce que les fonctions allumées, et son empreinte change avec elles", () => {
    setup([]);
    const off = current();
    expect(off.embed.description?.match(/^• \*\*[^*]+/gm)).toEqual(["• **Ton ambiance", "• **Ton nouveau profil"]);
    setup(["TCG_ENABLED"]);
    expect(current().fingerprint).not.toBe(off.fingerprint);
  });
  it("sans adresse fiable ou sur une instance isolée : refus", () => {
    setup([], "");
    expect(currentAppUpdateAnnouncement()).toBe("no_origin");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_URL", "essai.example");
    expect(currentAppUpdateAnnouncement()).toBe("no_origin");
  });
  it("respecte les limites de Discord en gardant des lignes entières et le lien", () => {
    const card = { title: "T".repeat(50), text: "x".repeat(400), href: "/", icon: "profil" as const };
    const link = "Ouvre GameNight : https://gamenight.example/";
    const embed = buildAppUpdateEmbed({ title: "t".repeat(400), dateLabel: "1 janvier 2027", cards: Array(20).fill(card) }, link);
    expect(embed.title).toHaveLength(256);
    const lines = embed.description!.split("\n");
    expect(embed.description!.length).toBeLessThanOrEqual(4096);
    expect(lines.filter((line) => line === `• **${card.title}** : ${card.text}`)).toHaveLength(8);
    expect(lines.slice(-3)).toEqual(["• Et d’autres nouveautés dans l’app.", "", link]);
  });
  it("aucune mise à jour écrite ne contient de mention ni de mise en forme Discord", () => {
    for (const { title, cards } of APP_UPDATES) {
      for (const text of [title, ...cards.flatMap((card) => [card.title, card.text])]) expect(text).not.toMatch(/@|<[#@:]|[*_~`|\n]/);
    }
  });
});
