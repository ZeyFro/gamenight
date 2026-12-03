/** Compteurs de docs/ETAT.md : seule source de vérité de l'avancement. Fichier autonome (aucun alias `@/`), utilisé aussi par scripts/etat-compteur.ts. */
export const ETAT_STATUSES = ["✅", "🟡", "❌", "⬜", "🚫"] as const;
export type EtatStatus = (typeof ETAT_STATUSES)[number];
export type EtatRow = { id: string; status: EtatStatus };
export type EtatCounts = { green: number; partial: number; ko: number; untested: number; removed: number; total: number };

const ID = /^[CDAS]\d{2,3}$/;

/** Lignes du tableau : première cellule = ID (C###, D##, A##, S##), quatrième cellule = statut commençant par l'un des cinq emojis. */
export function parseEtatRows(markdown: string): EtatRow[] {
  const rows: EtatRow[] = [];
  for (const line of markdown.replace(/\r\n/g, "\n").split("\n")) {
    if (!line.startsWith("| ")) continue;
    const cells = line.split(" | ").map((cell) => cell.replace(/^\|\s*|\s*\|$/g, "").trim());
    if (cells.length < 9 || !ID.test(cells[0])) continue;
    const status = ETAT_STATUSES.find((emoji) => cells[3].startsWith(emoji));
    if (!status) throw new Error(`Statut inconnu pour ${cells[0]} : « ${cells[3]} »`);
    rows.push({ id: cells[0], status });
  }
  return rows;
}

export function countEtat(rows: readonly EtatRow[]): EtatCounts {
  const count = (status: EtatStatus) => rows.filter((row) => row.status === status).length;
  const removed = count("🚫");
  return { green: count("✅"), partial: count("🟡"), ko: count("❌"), untested: count("⬜"), removed, total: rows.length - removed };
}

export const formatEtatCounters = (c: EtatCounts) =>
  `**Compteurs : ✅ ${c.green} / ${c.total} (hors 🚫 ${c.removed}) · 🟡 ${c.partial} · ❌ ${c.ko} · ⬜ ${c.untested}**`;

/** Compteurs affichés en tête du fichier, ou null s'ils sont absents. */
export function parseDisplayedCounters(markdown: string): { green: number; total: number } | null {
  const match = /\*\*Compteurs : ✅ (\d+) \/ (\d+)/.exec(markdown);
  return match ? { green: Number(match[1]), total: Number(match[2]) } : null;
}

/** Remplace la ligne de compteurs par une valeur DÉJÀ calculée (plusieurs fichiers : ETAT.md + ETAT_VERT.md). */
export function withCounters(markdown: string, counts: EtatCounts): string {
  return markdown.replace(/^\*\*Compteurs : .*$/m, formatEtatCounters(counts));
}

/** Remplace la ligne de compteurs par la valeur calculée sur ce seul document. */
export function withComputedCounters(markdown: string): string {
  return withCounters(markdown, countEtat(parseEtatRows(markdown)));
}
