import { plural } from "@/lib/plural";

const number = new Intl.NumberFormat("fr-FR");
const day = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", dateStyle: "long" });

export function formatNumber(value: number): string {
  return number.format(value);
}

/** Jour à Paris, le même au rendu serveur et dans le navigateur. */
export function formatDay(date: Date): string {
  return day.format(date);
}

export function count(value: number, singular: string, pluralForm?: string): string {
  return `${formatNumber(value)} ${plural(value, singular, pluralForm)}`;
}

/** Ce qui manque, en nombres seulement. */
export function missingSentence(missing: number, exclusive: number): string {
  if (missing === 0) return "Complet : il ne te manque aucune carte.";
  const exclusives = exclusive === 0 ? "" : missing === exclusive
    ? `, ${plural(exclusive, "exclusive", "toutes exclusives")}, à gagner par des exploits ou dans la Tour`
    : `, dont ${count(exclusive, "exclusive")}, à gagner par des exploits ou dans la Tour`;
  return `Il te manque ${count(missing, "carte")}${exclusives}.`;
}

export function albumGameHref(key: string): string {
  return `/cartes/album/${encodeURIComponent(key)}`;
}
