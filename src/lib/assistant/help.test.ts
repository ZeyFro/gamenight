import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { answerHelp, type HelpCommunity } from "./help";

const closed: HelpCommunity = { communityTeamsEnabled: false, playerClassifiedsEnabled: false, freeGamesEnabled: false, towerChallengesEnabled: false };
const open: HelpCommunity = { communityTeamsEnabled: true, playerClassifiedsEnabled: true, freeGamesEnabled: true, towerChallengesEnabled: true };
const FLAGS = ["WHO_PLAYS_TONIGHT_ENABLED", "TCG_ENABLED", "MISSIONS_ENABLED", "NEW_DESIGN_ENABLED", "TOWER_CHALLENGES_ENABLED", "NOTIFICATION_CENTER_ENABLED", "COMMUNITY_PICKER_ENABLED", "ACCOUNT_DELETION_ENABLED"];
const flags = (value: string) => FLAGS.forEach((name) => vi.stubEnv(name, value));
const hrefs = (question: string, community = open) => answerHelp(question, community).map(({ href }) => href);
afterEach(() => vi.unstubAllEnvs());

describe("aide de l'assistant", () => {
  it.each([
    ["Comment créer une soirée ?", "/sessions"], ["annule la soirée de vendredi", "/sessions"], ["comment voter ?", "/sessions"], ["à quoi sert la roulette", "/roulette"], ["c'est quoi la roulete", "/roulette"],
    ["COMMENT AJOUTER MES JEUX", "/bibliotheque"], ["comment relier steam", "/profil/jeux"], ["où sont mes cartes ?", "/cartes"], ["comment avoir des boosters", "/cartes"], ["c'est quoi les missions", "/missions"],
    ["comment mettre le mode sombre", "/apparence"], ["comment monter d'étage dans la tower", "/tower"], ["comment gagner de l'xp", "/classement"], ["couper les notifications", "/profil/parametres"],
    ["comment indiquer mes disponibilités", "/disponibilites"], ["où trouver des jeux gratuits", "/jeux-gratuits"], ["comment créer une famille", "/equipes"], ["comment changer de serveur", "/serveurs"],
    ["comment supprimer mon compte", "/profil/compte"], ["aide", "/guide"], ["comment organiser un tournoi", "/tournois"],
  ])("%s → %s", (question, href) => { flags("true"); expect(hrefs(question)).toContain(href); });

  it("ne parle jamais d'une fonction éteinte", () => {
    flags("");
    for (const [question, href] of [["où sont mes cartes", "/cartes"], ["les missions", "/missions"], ["mode sombre", "/apparence"], ["the tower", "/tower"], ["jeux gratuits", "/jeux-gratuits"], ["une famille", "/equipes"], ["supprimer mon compte", "/profil/compte"], ["qui est dispo ce soir", "/ce-soir"]]) {
      expect(hrefs(question, closed), question).not.toContain(href);
    }
  });

  it("connaît les échanges de cartes seulement quand ils sont ouverts", () => {
    const trades = ["TCG_ENABLED", "POTES_FRIENDS_ENABLED", "V6_ENABLED", "NEW_DESIGN_ENABLED", "CARD_TRADES_ENABLED"];
    trades.forEach((name) => vi.stubEnv(name, "true"));
    for (const question of ["comment échanger des cartes ?", "comment échanger mes doublons", "c'est quoi les échanges", "je veux faire un troc"]) {
      expect(answerHelp(question, open).map(({ title }) => title), question).toContain("Échanger des cartes");
    }
    expect(answerHelp("échange de cartes", open)).toHaveLength(1);
    for (const off of trades) {
      vi.stubEnv(off, "");
      expect(answerHelp("comment échanger des cartes ?", open).map(({ title }) => title), off).not.toContain("Échanger des cartes");
      vi.stubEnv(off, "true");
    }
  });

  it("ne répond pas à côté", () => { flags("true"); expect(answerHelp("quelle est la capitale du Pérou", open)).toEqual([]); });

  it("mène toujours à une page qui existe", () => {
    flags("true");
    const all = ["soirée", "annuler", "voter", "ce soir", "dispo", "calendrier", "jouer maintenant", "roulette", "tournoi", "bibliothèque", "steam", "commun", "wishlist", "gratuit", "carte", "mission", "boutique", "apparence", "pote", "famille", "annonce", "tower", "xp", "notif", "mes notifications", "profil", "changer de serveur", "mon compte", "guide"].flatMap((q) => hrefs(q));
    expect(new Set(all).size).toBeGreaterThan(20);
    for (const href of new Set(all)) expect(existsSync(`src/app${href}/page.tsx`), href).toBe(true);
  });
});
