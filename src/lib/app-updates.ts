import "server-only";
import { isFriendsEnabled } from "@/lib/friends-rules";
import { isIdeaBoxEnabled } from "@/lib/idea-box/config";
import { isMissionsEnabled } from "@/lib/missions/config";
import { isSeasonPassEnabled } from "@/lib/season-pass/config";
import { isShopRotationEnabled } from "@/lib/shop/config";
import { isTcgEnabled } from "@/lib/tcg/config";
import { isV6Enabled } from "@/lib/v6";
import { isYearRecapEnabled } from "@/lib/year-recap/config";

/**
 * Fenêtre « Les nouveautés » (V01) : les mises à jour de l'APP, écrites ici à la main. Rien à voir avec `home-whats-new.ts`, qui liste
 * l'activité du serveur. Aucune lecture en base, aucun appel Discord. Mode d'emploi : docs/NOUVEAUTES.md.
 */
export type AppUpdateIcon = "apparence" | "cartes" | "atelier" | "missions" | "boutique" | "profil" | "pass" | "idees" | "jeux" | "potes";

/** Ce que le navigateur reçoit d'une carte. */
export interface AppUpdateCard { title: string; text: string; href: string; icon: AppUpdateIcon }
export interface AppUpdateView { id: string; publishedAt: string; day: string; dateLabel: string; title: string; intro: string; cards: AppUpdateCard[] }

/** Interrupteurs dont une carte peut dépendre, évalués côté serveur : une fonction éteinte n'est jamais annoncée. */
const FEATURES = {
  cards: isTcgEnabled, missions: isMissionsEnabled, weeklyShop: isShopRotationEnabled, seasonPass: isSeasonPassEnabled, ideaBox: isIdeaBoxEnabled,
  yearRecap: () => isYearRecapEnabled(),
  // Fonctions livrées par leurs propres PR : mêmes conditions que leurs pages. Sans variable posée, aucune carte.
  trades: () => process.env["CARD_TRADES_ENABLED"] === "true" && isTcgEnabled() && isFriendsEnabled() && isV6Enabled(),
  miniGames: () => process.env["MINI_GAMES_ENABLED"] === "true",
  factions: () => process.env["FACTION_WAR_ENABLED"] === "true" && isV6Enabled(),
  assistant: () => process.env["ASSISTANT_ENABLED"] === "true",
  trophies: () => process.env["PROFILE_HIGHLIGHTS_ENABLED"] === "true" && isV6Enabled(),
  friendCard: () => process.env["FRIEND_CARD_ENABLED"] === "true" && isFriendsEnabled(),
  themes: () => process.env["APP_THEMES_ENABLED"] === "true" && isV6Enabled(),
};
export type AppUpdateFeature = keyof typeof FEATURES;
/** La carte « Factions » est-elle possible ? Sinon le cadre n’a pas à lire le réglage des familles. */
export const isFactionCardPossible = () => FEATURES.factions();

export interface AppUpdate {
  /** Stable et unique. */
  id: string;
  /** Instant de mise en ligne, UTC, ou `AT_LAUNCH`. Unique et croissant : c'est lui qui est comparé à la dernière consultation. */
  publishedAt: string;
  title: string;
  intro: string;
  /** `requires` absent : la fonction est ouverte dès que la V6 l'est. */
  cards: readonly (AppUpdateCard & { requires?: AppUpdateFeature })[];
}

/** Mise à jour datée du vrai lancement : la date vient de `WHATS_NEW_LAUNCH_DATE` (voir `launchInstant`). */
export const AT_LAUNCH = "lancement";

/** `WHATS_NEW_LAUNCH_DATE` au format AAAA-MM-JJ. Absente ou invalide : `null`, la mise à jour du lancement n'est pas publiée. */
export function launchInstant(env: Record<string, string | undefined> = process.env): string | null {
  const day = env.WHATS_NEW_LAUNCH_DATE ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  // Minuit UTC : le même jour à Paris. La relecture écarte les jours qui n'existent pas (30 février).
  const date = new Date(`${day}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day) ? date.toISOString() : null;
}

/** La plus récente en premier. */
export const APP_UPDATES: readonly AppUpdate[] = [
  {
    id: "2026-12-v6",
    publishedAt: AT_LAUNCH,
    title: "GameNight fait peau neuve",
    intro: "Un nouveau design, et plein de choses à découvrir.",
    cards: [
      { icon: "apparence", title: "Ton ambiance", text: "Passe en clair ou en sombre et choisis ta couleur.", href: "/apparence" },
      { icon: "cartes", title: "Cartes et boosters", text: "Participe aux soirées, ouvre tes boosters et remplis ton album.", href: "/cartes", requires: "cards" },
      { icon: "atelier", title: "L’atelier", text: "Recycle tes doublons pour fabriquer une carte qui te manque.", href: "/cartes/atelier", requires: "cards" },
      { icon: "missions", title: "Les missions", text: "Relève tes objectifs du jour et de la semaine.", href: "/missions", requires: "missions" },
      { icon: "boutique", title: "La boutique de la semaine", text: "Essaie les objets du moment sur ton profil avant de les acheter.", href: "/profil/boutique", requires: "weeklyShop" },
      { icon: "profil", title: "Ton nouveau profil", text: "Ton grade, tes récompenses et tes soirées au même endroit.", href: "/profil" },
      { icon: "pass", title: "Le pass de saison", text: "Gagne des points et récupère tes récompenses palier par palier.", href: "/pass", requires: "seasonPass" },
      { icon: "idees", title: "La boîte à idées", text: "Propose tes idées et soutiens celles des autres.", href: "/idees", requires: "ideaBox" },
      { icon: "cartes", title: "Les échanges de cartes", text: "Échange un doublon avec un pote, rareté contre rareté.", href: "/cartes/echanges", requires: "trades" },
      { icon: "jeux", title: "Les mini-jeux", text: "Réponds au quiz du jour et défie un pote aux cartes.", href: "/mini-jeux", requires: "miniGames" },
      { icon: "potes", title: "La guerre des factions", text: "Chaque mois, les familles s’affrontent. Tout ce que tu fais compte.", href: "/factions", requires: "factions" },
      { icon: "idees", title: "L’assistant", text: "Écris ce que tu veux faire en une phrase, il prépare tout.", href: "/assistant", requires: "assistant" },
      { icon: "pass", title: "La salle des trophées", text: "Mets tes plus beaux badges en avant et affiche ton statut du moment.", href: "/profil#trophees", requires: "trophies" },
      { icon: "potes", title: "Les cartes d’amitié", text: "Ouvre la fiche d’un ami pour voir votre carte évoluer.", href: "/potes", requires: "friendCard" },
      { icon: "apparence", title: "Les thèmes", text: "Change de thème, de barre d’XP et d’animation de victoire.", href: "/apparence#themes", requires: "themes" },
      { icon: "pass", title: "Ton bilan de l’année", text: "Revois tes soirées et tes jeux de l’année.", href: "/bilan", requires: "yearRecap" },
    ],
  },
];

/** `WHATS_NEW_WINDOW_ENABLED`, éteint par défaut. La fenêtre est dans le cadre V6 : sans lui, elle reste éteinte. */
export function isWhatsNewWindowEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.WHATS_NEW_WINDOW_ENABLED === "true" && isV6Enabled(env);
}

const PARIS = "Europe/Paris";
const DAY = new Intl.DateTimeFormat("sv-SE", { timeZone: PARIS });
const LABEL = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: PARIS });

/** Mises à jour à montrer, la plus récente en premier. Celle dont toutes les cartes sont fermées disparaît. */
export function visibleAppUpdates(updates: readonly AppUpdate[], isOpen: (feature: AppUpdateFeature) => boolean): AppUpdateView[] {
  return updates.flatMap(({ id, publishedAt: planned, title, intro, cards }) => {
    const publishedAt = planned === AT_LAUNCH ? launchInstant() : planned;
    if (publishedAt === null) return [];
    const date = new Date(publishedAt);
    const open = cards.filter(({ requires }) => !requires || isOpen(requires)).map(({ title, text, href, icon }) => ({ title, text, href, icon }));
    return open.length === 0 ? [] : [{ id, publishedAt, day: DAY.format(date), dateLabel: LABEL.format(date).replace(/^1 /, "1er "), title, intro, cards: open }];
  });
}

/** Mises à jour montrables maintenant, d'après les vrais interrupteurs. */
export function openAppUpdates(): AppUpdateView[] {
  return visibleAppUpdates(APP_UPDATES, (feature) => FEATURES[feature]());
}

export interface AppUpdatesProps {
  updates: AppUpdateView[];
  /** Compte créé le jour de la dernière mise à jour ou après : pour lui rien n'est nouveau, la fenêtre ne s'ouvre qu'à sa demande. */
  newcomer: boolean;
}

/** `null` : interrupteur éteint ou rien à annoncer, le cadre reste alors exactement le même. */
export function getAppUpdates(joinedAt: Date, familiesOpen = false): AppUpdatesProps | null {
  if (!isWhatsNewWindowEnabled()) return null;
  // « Factions » mène à une page vide tant que les familles sont fermées sur le serveur affiché : même règle que le menu (#1165).
  const updates = visibleAppUpdates(APP_UPDATES, (feature) => (feature !== "factions" || familiesOpen) && FEATURES[feature]());
  return updates.length === 0 ? null : { updates, newcomer: DAY.format(joinedAt) >= updates[0].day };
}
