import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countEtat, formatEtatCounters, parseDisplayedCounters, parseEtatRows, withComputedCounters, withCounters } from "./etat-compteur";

const etat = readFileSync(new URL("../../docs/ETAT.md", import.meta.url), "utf8");
const vert = readFileSync(new URL("../../docs/ETAT_VERT.md", import.meta.url), "utf8");
const cahier = readFileSync(new URL("../../docs/CAHIER_FINAL.md", import.meta.url), "utf8");
/** Les lignes vivent dans ETAT.md (non ✅) et ETAT_VERT.md (✅) : le compteur lit les deux. */
const rows = () => [...parseEtatRows(etat), ...parseEtatRows(vert)];

describe("docs/ETAT.md : seule source de vérité", () => {
  it("le compteur affiché en tête est celui qui est calculé depuis les lignes (échoue sinon : npm run etat:compteur)", () => {
    const counts = countEtat(rows());
    expect(parseDisplayedCounters(etat)).toEqual({ green: counts.green, total: counts.total });
  });

  it("chaque ID est unique et les 148 éléments du cahier y figurent tous", () => {
    const ids = rows().map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
    const cahierIds = [...cahier.matchAll(/^\| ([CD]\d+) \|/gm)].map((match) => match[1]);
    expect(cahierIds).toHaveLength(148);
    expect(cahierIds.filter((id) => !ids.includes(id))).toEqual([]);
  });

  it("les constats d'audit A01–A20 et les tests de sécurité S01–S12 ont leur ligne", () => {
    const ids = rows().map((row) => row.id);
    for (let n = 1; n <= 20; n++) expect(ids).toContain(`A${String(n).padStart(2, "0")}`);
    for (let n = 1; n <= 12; n++) expect(ids).toContain(`S${String(n).padStart(2, "0")}`);
  });

  it("les vingt lignes vertes du 29/11 sont ✅, C059 et C078 (votes) sont 🟡", () => {
    const status = new Map(rows().map((row) => [row.id, row.status]));
    for (const id of "C001 C007 C021 C030 C031 C035 C036 C037 C038 C039 C040 C044 C076 C077 C081 C084 C090 C091 C104 C128".split(" ")) expect(status.get(id), id).toBe("✅");
    // C020 : passé ✅ le 14/12/2026 sur validation écrite de Maxime (bouton « Remplacer » observé par !!ZeyFro, second remplacement couvert seulement par les tests).
    // C078 : passé ✅ le 18/12/2026 (vote de preuve clôturé, message du principal) ; C059 reste 🟡 faute de l'étape 5 (SQL) de PROCEDURES_PREUVES.md.
    expect(status.get("C059"), "C059").toBe("🟡");
    expect(status.get("C078"), "C078").toBe("✅");
  });

  it("la séparation est étanche : ETAT.md ne contient que des lignes non ✅, ETAT_VERT.md que des ✅", () => {
    expect(parseEtatRows(etat).filter((row) => row.status === "✅")).toEqual([]);
    expect(parseEtatRows(vert).filter((row) => row.status !== "✅")).toEqual([]);
  });
});

describe("calcul des compteurs", () => {
  const sample = `| C001 | a | s | ✅ | d | a | c | p | r |\n| C002 | a | s | 🟡 x | d | a | c | p | r |\n| A01 | a | s | ⬜ | d | a | c | p | r |\n| S01 | a | s | 🚫 | d | a | c | p | r |\n| C003 | a | s | ❌ | d | a | c | p | r |`;
  it("compte ✅ sur le total hors 🚫", () => {
    expect(countEtat(parseEtatRows(sample))).toEqual({ green: 1, partial: 1, ko: 1, untested: 1, removed: 1, total: 4 });
  });
  it("détecte un compteur faux et le recalcule", () => {
    const wrong = `**Compteurs : ✅ 99 / 4 (hors 🚫 1)**\n${sample}`;
    expect(parseDisplayedCounters(wrong)).toEqual({ green: 99, total: 4 });
    const fixed = withComputedCounters(wrong);
    expect(parseDisplayedCounters(fixed)).toEqual({ green: 1, total: 4 });
    expect(fixed).toContain(formatEtatCounters(countEtat(parseEtatRows(sample))));
  });
  it("écrit les compteurs calculés sur ETAT.md + ETAT_VERT.md, pas ceux du seul ETAT.md", () => {
    // Régression : ETAT.md ne contient plus aucune ligne ✅ (toutes dans ETAT_VERT.md) ;
    // écrire le compteur depuis ETAT.md seul afficherait « 0 / 64 ».
    const file = `**Compteurs : ✅ 0 / 64 (hors 🚫 0) · 🟡 0 · ❌ 0 · ⬜ 0**\n${sample}`;
    const both = { green: 119, total: 179, partial: 32, ko: 6, untested: 22, removed: 8 };
    expect(withCounters(file, both)).toContain("**Compteurs : ✅ 119 / 179 (hors 🚫 8) · 🟡 32 · ❌ 6 · ⬜ 22**");
    expect(parseDisplayedCounters(withCounters(file, both))).toEqual({ green: 119, total: 179 });
  });
  it("refuse un statut inconnu", () => {
    expect(() => parseEtatRows("| C001 | a | s | OK | d | a | c | p | r |")).toThrow(/Statut inconnu/);
  });
});
