// Règles de scripts/cards-production.mjs : cible, confirmations, état et activation des cartes Minecraft en production.
// Aucune connexion ouverte ici. Mode d'emploi : docs/IMPORT_CARTES.md.
import { createHash } from "node:crypto";
import { RefusalError, parseTarget } from "./db-migrate-lib.mjs";
import { EXPECTED_DISTRIBUTION, RARITIES, buildPlan } from "./import-cards-lib.mjs";

/** Un seul set, un seul fichier : ni l'un ni l'autre n'est un paramètre. */
export const SET = "minecraft";
export const FILE = "data/cartes/minecraft.json";
export const TOTAL = Object.values(EXPECTED_DISTRIBUTION).reduce((sum, count) => sum + count, 0);

/** Phrase à recopier pour chaque action qui écrit ; `essai` n'écrit jamais. */
export const ACTIONS = { essai: null, importer: "IMPORTER MINECRAFT", activer: "ACTIVER MINECRAFT", desactiver: "DESACTIVER MINECRAFT" };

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
    if (env.CARDS_CONFIRM_ACTION !== ACTIONS[action]) throw new RefusalError(`confirmation de l'action absente ou différente : recopier exactement « ${ACTIONS[action]} »`);
  }
  return { action, target, label };
}

/** Toutes les cartes du set, et le nombre de cartes actives des autres sets. */
export async function readState(db) {
  const cards = await db.card.findMany({
    where: { setCode: SET }, orderBy: { code: "asc" },
    select: { id: true, code: true, name: true, rarity: true, setCode: true, metadata: true, active: true },
  });
  return { cards, activeElsewhere: await db.card.count({ where: { active: true, setCode: { not: SET } } }) };
}

const countByRarity = (cards) => RARITIES.map((rarity) => cards.filter((card) => card.rarity === rarity).length).join("/");
const EXPECTED = RARITIES.map((rarity) => EXPECTED_DISTRIBUTION[rarity]).join("/");

export function formatState({ cards, activeElsewhere }) {
  return [
    `Cartes Minecraft en base : ${cards.length} sur ${TOTAL}, dont ${cards.filter((card) => card.active).length} actives`,
    `Répartition (${RARITIES.join("/")}) : ${countByRarity(cards)}, attendue ${EXPECTED}`,
    `Cartes actives des autres jeux, jamais modifiées ici : ${activeElsewhere}`,
  ];
}

/** Refuse un fichier qui n'a pas exactement les 30 cartes attendues : ici, un écart n'est pas un simple avertissement. */
export function assertExpectedFile(cards) {
  if (cards.length !== TOTAL || cards.some((card) => card.set !== SET) || countByRarity(cards) !== EXPECTED) {
    throw new RefusalError(`le fichier doit contenir ${TOTAL} cartes « ${SET} », réparties ${EXPECTED}`);
  }
}

/** La base contient-elle exactement les 30 cartes du fichier, à l'identique ? Sinon refus, ce qui annule la transaction en cours. */
export function assertMatchesFile(state, cards) {
  const plan = buildPlan(cards, state.cards, new Set());
  if (state.cards.length !== TOTAL || plan.unchanged.length !== TOTAL) {
    throw new RefusalError(`la base ne contient pas exactement les ${TOTAL} cartes du fichier (${plan.unchanged.length} identiques, ${state.cards.length} en base) : lancer d'abord l'import`);
  }
}

/**
 * Active ou désactive les cartes du fichier, dans UNE transaction. Activer exige les 30 cartes à l'identique ; désactiver reste
 * toujours possible, c'est le retour arrière. Renvoie le nombre de cartes changées et l'état obtenu.
 * @param {import("@prisma/client").PrismaClient} client
 */
export function setActive(client, cards, active) {
  const codes = cards.map((card) => card.code);
  return client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Card" WHERE "setCode" = ${SET} ORDER BY "code" FOR UPDATE`;
    if (active) assertMatchesFile(await readState(tx), cards);
    // Désactiver vise tout le set Minecraft, y compris une carte retirée du fichier depuis.
    const { count } = await tx.card.updateMany({ where: { setCode: SET, active: !active, ...(active ? { code: { in: codes } } : {}) }, data: { active } });
    const state = await readState(tx);
    if (state.cards.some((card) => card.active !== active)) throw new Error("état inattendu après écriture");
    return { count, state };
  }, { timeout: 60_000 });
}
