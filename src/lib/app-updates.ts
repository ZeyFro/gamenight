import "server-only";
import { isIdeaBoxEnabled } from "@/lib/idea-box/config";
import { isMissionsEnabled } from "@/lib/missions/config";
import { isSeasonPassEnabled } from "@/lib/season-pass/config";
import { isShopRotationEnabled } from "@/lib/shop/config";
import { isTcgEnabled } from "@/lib/tcg/config";
import { isV6Enabled } from "@/lib/v6";

/**
 * Fenêtre « Les nouveautés » (V01) : les mises à jour de l'APP, écrites ici à la main. Rien à voir avec `home-whats-new.ts`, qui liste
 * l'activité du serveur. Aucune lecture en base, aucun appel Discord. Mode d'emploi : docs/NOUVEAUTES.md.
 */
export type AppUpdateIcon = "apparence" | "cartes" | "atelier" | "missions" | "boutique" | "profil" | "pass" | "idees";

/** Ce que le navigateur reçoit d'une carte. */
export interface AppUpdateCard { title: string; text: string; href: string; icon: AppUpdateIcon }
export interface AppUpdateView { id: string; publishedAt: string; day: string; dateLabel: string; title: string; intro: string; cards: AppUpdateCard[] }

/** Interrupteurs dont une carte peut dépendre, évalués côté serveur : une fonction éteinte n'est jamais annoncée. */
const FEATURES = { cards: isTcgEnabled, missions: isMissionsEnabled, weeklyShop: isShopRotationEnabled, seasonPass: isSeasonPassEnabled, ideaBox: isIdeaBoxEnabled };
export type AppUpdateFeature = keyof typeof FEATURES;

export interface AppUpdate {
  /** Stable et unique. */
  id: string;
  /** Instant de mise en ligne, UTC. Unique et croissant : c'est lui qui est comparé à la dernière consultation. */
  publishedAt: string;
  title: string;
  intro: string;
  /** `requires` absent : la fonction est ouverte dès que la V6 l'est. */
  cards: readonly (AppUpdateCard & { requires?: AppUpdateFeature })[];
}

/** La plus récente en premier. */
export const APP_UPDATES: readonly AppUpdate[] = [
  {
    id: "2026-12-v6",
    publishedAt: "2026-12-24T08:00:00.000Z",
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
  return updates.flatMap(({ id, publishedAt, title, intro, cards }) => {
    const date = new Date(publishedAt);
    const open = cards.filter(({ requires }) => !requires || isOpen(requires)).map(({ title, text, href, icon }) => ({ title, text, href, icon }));
    return open.length === 0 ? [] : [{ id, publishedAt, day: DAY.format(date), dateLabel: LABEL.format(date), title, intro, cards: open }];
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
export function getAppUpdates(joinedAt: Date): AppUpdatesProps | null {
  if (!isWhatsNewWindowEnabled()) return null;
  const updates = openAppUpdates();
  return updates.length === 0 ? null : { updates, newcomer: DAY.format(joinedAt) >= updates[0].day };
}
