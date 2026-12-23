/**
 * Catalogue de cartes de la recette (PR « parcours cartes »). Importé par `scripts/seed-recette.mjs` et par `e2e/support/cartes.ts`.
 *
 * Le tirage d'un booster est aléatoire ; ce catalogue le rend sans effet :
 *  - UNE seule carte tirable : une rareté absente se replie sur la Commune, donc un booster donne toujours 5 fois « Veilleur » ;
 *  - une carte exclusive, jamais tirée ni fabriquée : l'album n'est jamais complet et aucune récompense d'album ne s'ajoute ;
 *  - une carte importée mais pas activée. Le parcours l'active APRÈS l'ouverture : c'est alors la seule à fabriquer. Active dès le
 *    départ, elle pourrait sortir du booster (tout ce qui se fabrique se tire aussi) et rien ne serait garanti.
 *
 * Aucune image : la carte affiche le visuel neutre.
 */
export const CARD_GAME = { key: "recette-tour", name: "Tour de Recette" };

export const CARDS = {
  drawn: { code: "recette-tour-001", name: "Veilleur de Recette", number: 1, active: true },
  upcoming: { code: "recette-tour-002", name: "Forgeronne de Recette", number: 2, active: false },
  exclusive: { code: "recette-tour-003", name: "Fantôme Secret de Recette", number: 3, active: true, exclusive: true },
};

/** Idempotent : remet aussi « Forgeronne » en attente d'activation. @param {import("@prisma/client").PrismaClient} db */
export async function seedRecetteCards(db) {
  for (const { code, name, number, active, exclusive } of Object.values(CARDS)) {
    const data = {
      name,
      active,
      rarity: /** @type {const} */ ("COMMON"),
      setCode: CARD_GAME.key,
      metadata: { game: CARD_GAME.name, number, ...(exclusive && { exclusive }) },
    };
    await db.card.upsert({ where: { code }, create: { code, ...data }, update: data });
  }
}
