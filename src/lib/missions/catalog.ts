/**
 * Catalogue FERMÉ des types de missions (R08) : du code, pas de table de définitions. Pures : aucune I/O, aucune lecture
 * d'environnement. Chaque type s'appuie sur un signal que GameNight suit DÉJÀ (aucun nouveau tracking). T05 ne journalise ni
 * recyclage ni échange : la progression est donc un compteur de la mission elle-même, alimenté par évènement (PR4), jamais une
 * relecture de ledger.
 *
 * Constantes PROPOSÉES (nombre de missions, cibles, poids), à valider par Maxime.
 */
import { plural } from "@/lib/plural";

export type MissionScopeName = "DAILY" | "WEEKLY";
export const MISSION_SCOPES: readonly MissionScopeName[] = ["DAILY", "WEEKLY"];

/** Nombre de missions tirées par période (le coffre du jour, PR3, exige les 3 du jour). */
export const DAILY_MISSION_COUNT = 3;
export const WEEKLY_MISSION_COUNT = 3;

/** Contexte passé en paramètre aux prédicats (jamais lu depuis l'environnement ni la base ici). */
export interface MissionContext {
  /** Le joueur a lié Steam ET activé le partage (`sharesSteamActivity`, src/lib/steam-privacy.ts). */
  steamShared: boolean;
  /** R12 : accord « jeu affiché sur Discord » donné et parties vocales ouvertes (autre voie vers « avec des potes »). */
  discordParty?: boolean;
  /** Le TCG est utilisable (`isTcgEnabled()`, src/lib/tcg/config.ts, évalué par l'appelant). */
  tcgUsable: boolean;
  /** Au moins une carte peut sortir d'un booster (`hasDrawableCard`) : sinon « Ouvrir un booster » serait impossible. */
  cardsAvailable: boolean;
  /** Exemplaires en trop recyclables (la dernière copie de chaque carte est gardée), toutes cartes confondues. */
  recyclableCopies: number;
  /** Il manque au joueur au moins UNE carte fabricable (jeu et rareté) dont il a le coût en fragments. */
  canCraft: boolean;
  /** Au moins un ami ACCEPTED membre actif de la communauté ET au moins un doublon échangeable (non exclusif). */
  canTrade: boolean;
  /** Jeux de la wishlist de la communauté encore votables (pas achetés) et SANS vote du joueur. Indépendant de Steam et du TCG. */
  unvotedWishlistGames: number;
  /** Jeux de la bibliothèque commune de la communauté (au moins un membre actif les possède) : ce que la tierlist propose de classer. */
  libraryGames: number;
  /** Mini-jeux ouverts ET quiz du jour pas encore fini par le joueur. Indépendant de Steam et du TCG. */
  quizOpen?: boolean;
}

/** Contexte « joueur sans rien » (Steam non partagé, TCG inutilisable) : base des tests et des profils. */
export const EMPTY_MISSION_CONTEXT: MissionContext = {
  steamShared: false, tcgUsable: false, cardsAvailable: false, recyclableCopies: 0, canCraft: false, canTrade: false,
  unvotedWishlistGames: 0, libraryGames: 0,
};

export interface MissionTargetRange {
  min: number;
  max: number;
  /** Pas des cibles tirables (min, min+pas, … ≤ max). */
  step: number;
}

export interface MissionTypeDef {
  id: string;
  /** Unité accordée selon la cible par `missionLabel` (plural). */
  unitSingular: string;
  unitPlural: string;
  /** Verbe/forme de la mission, `{n}` = cible + unité (ex. « Jouer {n} »). */
  template: string;
  /** Portées possibles, avec la plage de cibles de chacune. */
  targets: Partial<Record<MissionScopeName, MissionTargetRange>>;
  /** Poids de tirage par portée (entier > 0), absent = type non proposé pour cette portée. */
  weights: Partial<Record<MissionScopeName, number>>;
  /** Portées où le type n'est qu'une RÉSERVE : tiré seulement quand les autres types ne suffisent pas à remplir la période. */
  reserve?: readonly MissionScopeName[];
  /** Signal existant dont PR4 branchera `recordMissionProgress` (documentation). */
  signal: string;
  /** Prédicat pur : la mission est proposable à ce joueur pour cette portée (la cible minimale peut dépendre de la portée). */
  eligible: (ctx: MissionContext, scope: MissionScopeName) => boolean;
  /** Cible à ne pas dépasser pour ce joueur (au moins la cible minimale quand `eligible` est vrai). Absent = toute la plage. */
  maxTarget?: (ctx: MissionContext) => number;
}

const always = (): boolean => true;
const needsSteam = (ctx: MissionContext): boolean => ctx.steamShared;
const canOpenBooster = (ctx: MissionContext): boolean => ctx.tcgUsable && ctx.cardsAvailable;
/** Recyclage : le joueur a au moins autant de doublons que la cible MINIMALE du type pour cette portée. */
const canRecycle = (ctx: MissionContext, scope: MissionScopeName): boolean =>
  ctx.tcgUsable && ctx.recyclableCopies >= minTarget("CARD_RECYCLED", scope);
const canCraftAny = (ctx: MissionContext): boolean => ctx.tcgUsable && ctx.canCraft;
const canTradeAny = (ctx: MissionContext): boolean => ctx.tcgUsable && ctx.canTrade;
/** Vote wishlist : il reste au moins autant de jeux sans vote du joueur que la cible minimale (sinon la mission serait impossible). */
const canVoteWishlist = (ctx: MissionContext, scope: MissionScopeName): boolean =>
  ctx.unvotedWishlistGames >= minTarget("WISHLIST_VOTED", scope);
/** Cible minimale d'un type pour la portée (lue à l'appel : `MISSION_TYPES` est défini plus bas). */
function minTarget(id: string, scope: MissionScopeName): number {
  return MISSION_TYPES.find(def => def.id === id)?.targets[scope]?.min ?? 1;
}

export const MISSION_TYPES: readonly MissionTypeDef[] = [
  {
    id: "STEAM_PLAY_MINUTES",
    unitSingular: "minute", unitPlural: "minutes", template: "Jouer {n} sur Steam",
    targets: { DAILY: { min: 30, max: 120, step: 30 }, WEEKLY: { min: 180, max: 600, step: 60 } },
    weights: { DAILY: 4, WEEKLY: 4 },
    // R01 : minutes comptées par `computeSampleCredit` (src/lib/steam-play-xp-rules.ts), appliquées à `SteamPlayDay.minutes`
    // dans src/lib/steam-play-xp.ts → PR4 y ajoute le delta de minutes créditées.
    signal: "R01 minutes Steam comptées (steam-play-xp)",
    eligible: needsSteam,
  },
  {
    id: "STEAM_PARTY",
    unitSingular: "partie détectée", unitPlural: "parties détectées", template: "Lancer {n} avec des potes",
    // Pas de mission DU JOUR (décision du propriétaire) : hebdomadaire seulement.
    targets: { WEEKLY: { min: 2, max: 4, step: 1 } },
    weights: { WEEKLY: 3 },
    // R02 : `detectParties` (steam-play-xp-rules.ts) → crédit de partie dans steam-play-xp.ts ; PR4 incrémente à chaque partie créditée.
    signal: "R02 partie détectée (detectParties)",
    eligible: (ctx) => ctx.steamShared || Boolean(ctx.discordParty),
  },
  {
    id: "SESSION_VALIDATED",
    unitSingular: "soirée validée", unitPlural: "soirées validées", template: "Faire {n}",
    // Pas de mission DU JOUR (décision du propriétaire) : hebdomadaire seulement.
    targets: { WEEKLY: { min: 1, max: 2, step: 1 } },
    weights: { WEEKLY: 3 },
    // R04 : `awardSessionValidatedBonus` (src/lib/session-validated-bonus.ts), appelé à la validation des résultats ; PR4 y incrémente
    // chaque participant crédité.
    signal: "R04 soirée validée (awardSessionValidatedBonus)",
    eligible: always,
  },
  {
    id: "BOOSTER_OPENED",
    unitSingular: "booster", unitPlural: "boosters", template: "Ouvrir {n}",
    targets: { DAILY: { min: 1, max: 1, step: 1 }, WEEKLY: { min: 2, max: 5, step: 1 } },
    weights: { DAILY: 4, WEEKLY: 4 },
    // T04 : `openBooster` (src/lib/tcg/booster-service.ts) ; PR4 incrémente après une ouverture réussie.
    signal: "T04 booster ouvert (openBooster)",
    eligible: canOpenBooster,
  },
  {
    id: "CARD_RECYCLED",
    unitSingular: "carte", unitPlural: "cartes", template: "Recycler {n} en fragments",
    targets: { DAILY: { min: 2, max: 6, step: 2 }, WEEKLY: { min: 6, max: 20, step: 2 } },
    weights: { DAILY: 2, WEEKLY: 3 },
    // T05 : `recycleDuplicates` (src/lib/tcg/duplicate-service.ts) ; PR4 incrémente du nombre d'exemplaires recyclés.
    signal: "T05 recyclage (recycleDuplicates)",
    eligible: canRecycle,
    // Sans carte tirable, aucun booster n'apportera d'autre doublon : ceux du joueur sont la limite.
    maxTarget: ctx => (ctx.cardsAvailable ? Infinity : ctx.recyclableCopies),
  },
  {
    id: "CARD_CRAFTED",
    unitSingular: "carte", unitPlural: "cartes", template: "Fabriquer {n}",
    // Cible fixe de 1 : `canCraft` garantit UNE fabrication. L'augmenter exigerait de compter les fabrications possibles.
    targets: { WEEKLY: { min: 1, max: 1, step: 1 } },
    weights: { WEEKLY: 2 },
    // T05 : `craftMissingCard` (duplicate-service.ts) ; PR4 incrémente après une fabrication réussie.
    signal: "T05 fabrication (craftMissingCard)",
    eligible: canCraftAny,
  },
  {
    id: "CARD_TRADED",
    unitSingular: "échange de cartes", unitPlural: "échanges de cartes", template: "Réaliser {n}",
    targets: { WEEKLY: { min: 1, max: 1, step: 1 } },
    weights: { WEEKLY: 2 },
    // T05 : `executeCardTrade` (duplicate-service.ts) ; PR4 incrémente les DEUX participants après un échange réussi.
    signal: "T05 échange (executeCardTrade)",
    eligible: canTradeAny,
  },
  {
    id: "WISHLIST_VOTED",
    unitSingular: "jeu", unitPlural: "jeux", template: "Voter pour {n} de la wishlist",
    // Mission DU JOUR seulement (décision du propriétaire). Un PREMIER vote compte, 👍 comme 👎 ; changer d'avis ne compte pas.
    targets: { DAILY: { min: 2, max: 2, step: 1 } },
    weights: { DAILY: 3 },
    signal: "Wishlist vote créé (voteWishlistAction)",
    eligible: canVoteWishlist,
  },
  {
    id: "QUIZ_FINISHED",
    unitSingular: "quiz du jour", unitPlural: "quiz du jour", template: "Finir {n}",
    // Mission DU JOUR seulement : sans les cartes, il n'y avait pas trois types possibles. Le score ne compte pas.
    targets: { DAILY: { min: 1, max: 1, step: 1 } },
    weights: { DAILY: 3 },
    signal: "J01 dernière réponse du quiz (answerQuiz)",
    eligible: ctx => Boolean(ctx.quizOpen),
  },
  {
    id: "WISHLIST_PROPOSED",
    unitSingular: "jeu", unitPlural: "jeux", template: "Proposer {n} à la wishlist",
    // Hebdomadaire ; au jour, seulement en réserve. Un jeu déjà présent dans la wishlist ne compte pas.
    targets: { DAILY: { min: 1, max: 1, step: 1 }, WEEKLY: { min: 1, max: 1, step: 1 } },
    weights: { DAILY: 1, WEEKLY: 3 },
    reserve: ["DAILY"],
    signal: "Wishlist jeu proposé (proposeWishlistGameAction)",
    eligible: always,
  },
  // Réserves du jour : sans Steam ni cartes, il faut quand même trois missions par jour.
  {
    id: "AVAILABILITY_SET",
    unitSingular: "disponibilité", unitPlural: "disponibilités", template: "Indiquer {n}",
    targets: { DAILY: { min: 1, max: 1, step: 1 } },
    weights: { DAILY: 3 },
    reserve: ["DAILY"],
    signal: "Disponibilités créneau ou exception enregistré (addWeeklySlot, upsertOverride)",
    eligible: always,
  },
  {
    id: "TIERLIST_RANKED",
    unitSingular: "jeu", unitPlural: "jeux", template: "Classer {n} dans ta tierlist",
    // Un nouveau classement ou un changement de rang compte : la mission reste faisable quand tout est déjà classé.
    targets: { DAILY: { min: 2, max: 2, step: 1 } },
    weights: { DAILY: 3 },
    reserve: ["DAILY"],
    signal: "Tierlist jeu classé ou déplacé (setGameTierAction)",
    eligible: (ctx, scope) => ctx.libraryGames >= minTarget("TIERLIST_RANKED", scope),
  },
];

const BY_ID: ReadonlyMap<string, MissionTypeDef> = new Map(MISSION_TYPES.map(def => [def.id, def]));

export function getMissionType(id: string): MissionTypeDef | null {
  return BY_ID.get(id) ?? null;
}

/** Cibles tirables d'un type pour une portée (min, min+pas, … ≤ max) ; vide si le type n'existe pas pour cette portée. */
export function targetChoices(def: MissionTypeDef, scope: MissionScopeName): number[] {
  const range = def.targets[scope];
  if (!range) return [];
  const out: number[] = [];
  for (let n = range.min; n <= range.max; n += range.step) out.push(n);
  return out;
}

/** Types proposables à ce joueur pour une portée : portée définie, poids > 0 et prédicat vrai. */
export function eligibleMissionTypes(scope: MissionScopeName, ctx: MissionContext): MissionTypeDef[] {
  return MISSION_TYPES.filter(def => (def.weights[scope] ?? 0) > 0 && def.targets[scope] !== undefined && def.eligible(ctx, scope));
}

/** Erreurs de cohérence du catalogue (liste vide = valide). Gardé par un test. */
export function validateCatalog(types: readonly MissionTypeDef[] = MISSION_TYPES): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const def of types) {
    if (!/^[A-Z][A-Z0-9_]{1,39}$/.test(def.id)) errors.push(`${def.id} : identifiant invalide (MAJUSCULES_ET_TIRETS_BAS, 40 caractères au plus)`);
    if (seen.has(def.id)) errors.push(`${def.id} : identifiant en double`);
    seen.add(def.id);
    if (!def.template.includes("{n}")) errors.push(`${def.id} : le gabarit doit contenir {n}`);
    if (!def.unitSingular || !def.unitPlural) errors.push(`${def.id} : unité manquante`);
    if (!def.signal) errors.push(`${def.id} : signal existant non documenté`);
    let scopes = 0;
    for (const scope of MISSION_SCOPES) {
      const range = def.targets[scope];
      const weight = def.weights[scope];
      if ((range === undefined) !== (weight === undefined)) errors.push(`${def.id} ${scope} : cibles et poids doivent aller ensemble`);
      if (!range || weight === undefined) continue;
      scopes += 1;
      if (!Number.isInteger(range.min) || !Number.isInteger(range.max) || !Number.isInteger(range.step)) errors.push(`${def.id} ${scope} : cibles non entières`);
      if (range.min < 1) errors.push(`${def.id} ${scope} : cible minimale < 1`);
      if (range.max < range.min) errors.push(`${def.id} ${scope} : max < min`);
      if (range.step < 1) errors.push(`${def.id} ${scope} : pas < 1`);
      if (!Number.isInteger(weight) || weight < 1) errors.push(`${def.id} ${scope} : poids invalide`);
    }
    if (scopes === 0) errors.push(`${def.id} : aucune portée`);
  }
  return errors;
}

/** Libellé français d'une mission, ex. « Ouvrir 2 boosters », « Jouer 60 minutes sur Steam ». */
export function missionLabel(def: MissionTypeDef, target: number): string {
  const unit = plural(target, def.unitSingular, def.unitPlural);
  return def.template.replace("{n}", `${target} ${unit}`);
}
