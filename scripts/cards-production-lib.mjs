// Règles de scripts/cards-production.mjs : cible, confirmations, état et activation des cartes d'un jeu en production.
// Aucune connexion ouverte ici. Mode d'emploi : docs/IMPORT_CARTES.md.
import { createHash } from "node:crypto";
import { RefusalError, parseTarget } from "./db-migrate-lib.mjs";
import { GAMES } from "./cards-games.mjs";
import { RARITIES, buildPlan } from "./import-cards-lib.mjs";

/** Verbe de la phrase à recopier pour chaque action qui écrit (suivi du jeu) ; `essai` n'écrit jamais. */
export const ACTIONS = { essai: null, importer: "IMPORTER", activer: "ACTIVER", desactiver: "DESACTIVER" };

/** « IMPORTER GTA 5 » : sans accent ni apostrophe, donc sans surprise à la saisie. */
export function confirmPhrase(action, game) {
  return `${ACTIONS[action]} ${game.slug.replaceAll("-", " ").toUpperCase()}`;
}

export const dataFile = (game) => `data/cartes/${game.slug}.json`;

/** Nom exact de la base et empreinte de l'hôte : deux bases de même nom se distinguent, sans afficher l'hôte. */
export function targetLabel(target) {
  return `${target.database}-${createHash("sha256").update(`${target.host}:${target.port}/${target.database}`).digest("hex").slice(0, 8)}`;
}

/**
 * Contrôle tout ce qui ne demande pas la base. Hors machine locale, le script ne tourne que dans GitHub Actions, sur `main`.
 * @param {Record<string, string | undefined>} env
 */
export function readRequest(env) {
  const action = env.CARDS_ACTION || "essai";
  if (!Object.hasOwn(ACTIONS, action)) throw new RefusalError("action inconnue (essai, importer, activer ou desactiver)");
  const game = GAMES.find((candidate) => candidate.slug === (env.CARDS_GAME || "minecraft"));
  if (!game) throw new RefusalError("jeu inconnu (voir la liste du workflow)");
  if (!env.CARDS_PRODUCTION_DATABASE_URL) throw new RefusalError("CARDS_PRODUCTION_DATABASE_URL est absente");
  const target = parseTarget(env.CARDS_PRODUCTION_DATABASE_URL);
  if (target.pooled) throw new RefusalError("hôte poolé refusé : utiliser l'URL directe");
  if (target.local) {
    if (!/^gamenight_[a-z0-9_]+$/.test(target.database)) throw new RefusalError("base locale refusée : le nom doit commencer par gamenight_");
  } else if (env.GITHUB_ACTIONS !== "true" || env.GITHUB_REF !== "refs/heads/main") {
    throw new RefusalError("base distante : ce script ne se lance que par le workflow GitHub, depuis main");
  }
  const label = targetLabel(target);
  if (action !== "essai") {
    if (env.CARDS_CONFIRM_DATABASE !== label) throw new RefusalError("confirmation de la base absente ou différente : recopier l'identifiant affiché par l'essai");
    const phrase = confirmPhrase(action, game);
    if (env.CARDS_CONFIRM_ACTION !== phrase) throw new RefusalError(`confirmation de l'action absente ou différente : recopier exactement « ${phrase} »`);
  }
  return { action, game, target, label };
}

/** Toutes les cartes du jeu, et le nombre de cartes actives des autres jeux. */
export async function readState(db, game) {
  const cards = await db.card.findMany({
    where: { setCode: game.slug }, orderBy: { code: "asc" },
    select: { id: true, code: true, name: true, rarity: true, setCode: true, metadata: true, active: true },
  });
  return { cards, activeElsewhere: await db.card.count({ where: { active: true, setCode: { not: game.slug } } }) };
}

const countByRarity = (cards) => RARITIES.map((rarity) => cards.filter((card) => card.rarity === rarity).length).join("/");

/** `cards` : le fichier, ou `null` pour une désactivation, qui n'en dépend pas. */
export function formatState({ cards: stored, activeElsewhere }, game, cards) {
  return [
    `Cartes ${game.title} en base : ${stored.length}${cards ? ` sur ${cards.length}` : ""}, dont ${stored.filter((card) => card.active).length} actives`,
    `Répartition (${RARITIES.join("/")}) : ${countByRarity(stored)}`,
    `Cartes actives des autres jeux, jamais modifiées ici : ${activeElsewhere}`,
  ];
}

/** Refuse un fichier qui n'est pas celui du jeu choisi. La répartition, elle, n'est qu'un avertissement (`validateCards`). */
export function assertExpectedFile(cards, game) {
  const foreign = cards.find((card) => card.set !== game.slug || card.game !== game.title
    || !card.code.startsWith(`${game.prefix}-`) || !card.image.startsWith(`/cartes/${game.slug}/`));
  if (foreign) {
    throw new RefusalError(`${dataFile(game)} : la carte ${foreign.code} n'est pas une carte « ${game.title} » (set « ${game.slug} », code « ${game.prefix}-… », images dans /cartes/${game.slug}/)`);
  }
}

/** La base contient-elle exactement les cartes du fichier, à l'identique ? Sinon refus, ce qui annule la transaction en cours. */
export function assertMatchesFile(state, cards) {
  const plan = buildPlan(cards, state.cards, new Set());
  if (state.cards.length !== cards.length || plan.unchanged.length !== cards.length) {
    throw new RefusalError(`la base ne contient pas exactement les ${cards.length} cartes du fichier (${plan.unchanged.length} identiques, ${state.cards.length} en base) : lancer d'abord l'import`);
  }
}

/**
 * Active ou désactive les cartes d'un jeu, dans UNE transaction. Activer exige les cartes du fichier à l'identique ; désactiver reste
 * toujours possible, sans fichier : c'est le retour arrière. Renvoie le nombre de cartes changées et l'état obtenu.
 * @param {import("@prisma/client").PrismaClient} client
 * @param {object[] | null} cards cartes du fichier, `null` pour désactiver
 */
export function setActive(client, game, cards, active) {
  return client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Card" WHERE "setCode" = ${game.slug} ORDER BY "code" FOR UPDATE`;
    if (active) assertMatchesFile(await readState(tx, game), cards);
    // Désactiver vise tout le jeu, y compris une carte retirée du fichier depuis.
    const { count } = await tx.card.updateMany({ where: { setCode: game.slug, active: !active, ...(active ? { code: { in: cards.map((card) => card.code) } } : {}) }, data: { active } });
    const state = await readState(tx, game);
    if (state.cards.some((card) => card.active !== active)) throw new Error("état inattendu après écriture");
    return { count, state };
  }, { timeout: 60_000 });
}
