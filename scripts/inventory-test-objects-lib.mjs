// Nettoyage des objets de recette — règles PURES de reconnaissance.
//
// Un objet n'est candidat que s'il porte le marqueur explicite « [TEST] »
// (insensible à la casse) dans son nom/titre, ou si l'équipe s'appelle
// exactement « TEST RECETTE ». Aucune ressemblance, aucun « test » seul :
// une vraie soirée nommée « Soirée test » n'est JAMAIS candidate.

/** Marqueur de recette dans un nom ou un titre : « [TEST] », « [test] ». */
export function isTestObjectName(name) {
  if (typeof name !== "string") return false;
  return /\[TEST\]/i.test(name);
}

/** Nom d'équipe de recette : « TEST RECETTE » (espaces/emoji autour tolérés). */
export function isTestTeamName(name) {
  if (typeof name !== "string") return false;
  const normalized = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .toUpperCase();
  return normalized === "TEST RECETTE" || normalized.startsWith("TEST RECETTE ");
}

/**
 * Filtre une liste d'objets { id, label } et renvoie les candidats.
 * `kind` sert seulement au rapport.
 */
export function selectTestObjects(rows, kind, matcher = isTestObjectName) {
  return rows
    .filter((row) => matcher(row.label))
    .map((row) => ({ kind, ...row }));
}
