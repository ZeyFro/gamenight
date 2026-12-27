import { FRIEND_TIERS } from "./friend-card-rules";
import { AURA_SHOP_PRICES, AURAS, type AuraId, type AuraRarity } from "./auras";
import { seasonTheme, THEMED_SEASONS } from "./season-pass/theme";
import { compareTowerRanks, TOWER_STEPS, type TowerPersonalRank } from "./tower-ranks";
/**
 * Catalogue de personnalisation du profil (PROFILE_CUSTOMIZATION_ENABLED).
 *
 * DONNÉES DE PRÉSENTATION UNIQUEMENT : aucun élément ne donne d'étage, d'XP, de priorité ni de droit.
 * Module pur (aucun accès base) : le rendu passe par des classes CSS dérivées de l'identifiant du
 * catalogue (`pc-<id>`, définies dans globals.css), jamais par une valeur libre saisie par un membre.
 *
 * Trois modes d'obtention, sans paiement :
 * - SHOP : boutique XP existante (le solde dépensable `xpBalance` est débité, le niveau reste) ; `retired` = plus en vente,
 *   mais toujours possédé, équipable et affiché chez ceux qui l'ont acheté : ne jamais supprimer une telle entrée ;
 * - EARNED : gagné par un événement (étages, grade, saisons, tournois, défis), jamais achetable ;
 * - BOOSTER : exclusif réservé aux membres portant le drapeau d'éligibilité « booster-support »
 *   (simple drapeau lisible, l'attribution viendra d'une autre PR).
 */

export const PROFILE_COSMETIC_KINDS = [
  "NAME_FONT", // police du pseudo
  "NAME_STYLE", // couleurs / dégradés du pseudo
  "CARD_THEME", // thème de la carte de profil
  "FRAME_FX", // aura derrière la photo (`aura-*`) ou ancien cadre animé (`frame-*`)
  "BANNER_FX", // bannière animée (dégradé CSS, jamais une URL)
  "EFFECT", // brillance, flammes, particules
  "PROFILE_TITLE", // titre sous le pseudo
  "ENTRANCE", // effet d'entrée de la carte
] as const;
export type ProfileCosmeticKind = (typeof PROFILE_COSMETIC_KINDS)[number];

export const PROFILE_KIND_LABELS: Record<ProfileCosmeticKind, string> = {
  NAME_FONT: "Police du pseudo",
  NAME_STYLE: "Couleur du pseudo",
  CARD_THEME: "Thème de carte",
  FRAME_FX: "Aura",
  BANNER_FX: "Bannière animée",
  EFFECT: "Effet",
  PROFILE_TITLE: "Titre sous le pseudo",
  ENTRANCE: "Effet d'entrée",
};

/** Champ de `ProfileCustomization` porté par chaque type. */
export const PROFILE_KIND_FIELD = {
  NAME_FONT: "nameFontId",
  NAME_STYLE: "nameStyleId",
  CARD_THEME: "cardThemeId",
  FRAME_FX: "frameFxId",
  BANNER_FX: "bannerFxId",
  EFFECT: "effectId",
  PROFILE_TITLE: "titleId",
  ENTRANCE: "entranceId",
} as const satisfies Record<ProfileCosmeticKind, string>;
export type ProfileCustomizationField = (typeof PROFILE_KIND_FIELD)[ProfileCosmeticKind];

/** Drapeau d'éligibilité aux exclusifs boosters (`ProfileEntitlement.key`, source BOOSTER). */
export const BOOSTER_ELIGIBILITY_KEY = "booster-support";

export const TOWER_GRADES = [...TOWER_STEPS.map(step => step.rank), "King of the Tower"] as const;
export type EarnGrade = TowerPersonalRank;

export type EarnRule =
  | { type: "floors"; min: number } // étages gagnés (permanents)
  | { type: "grade"; grade: Exclude<EarnGrade, "Régulier"> } // Ranker : atteint aussi par High Ranker
  | { type: "seasons"; min: number } // saisons Tower terminées
  | { type: "tournamentWins"; min: number } // tournois remportés
  | { type: "challenges"; min: number } // défis validés
  | { type: "completedAlbums"; min: number } // jeux dont l'album a été complété à 100 % (attribué par tcg/album-reward-service.ts)
  | { type: "seasonPass" } // palier du pass de saison (attribué par season-pass/service.ts)
  | { type: "duoEvenings"; min: number } // soirées jouées avec un même ami (attribué aux deux par friend-card.ts)
  | { type: "manual" }; // jamais automatique : seule une attribution explicite (`grantProfileEntitlement`) la donne

export type RewardGate = "towerCosmetics" | "seasonPass";

export type Acquisition =
  /**
   * `retired` : retiré de la vente. Reste en mode SHOP pour que `resolveOwnedIds` garde la possession des acheteurs.
   * `rotationOnly` : vendu par la boutique de la semaine seulement, jamais par la boutique permanente.
   */
  | { mode: "SHOP"; price: number; retired?: true; rotationOnly?: true }
  /** `gate` : récompense derrière un interrupteur, ni attribuée ni annoncée tant qu'il est éteint (`isClosedReward`, reward-gates.ts). */
  | { mode: "EARNED"; rule: EarnRule; hint: string; gate?: RewardGate }
  | { mode: "BOOSTER"; hint: string };

export type ProfileCosmetic = {
  id: string;
  kind: ProfileCosmeticKind;
  name: string;
  description: string;
  acquisition: Acquisition;
  /**
   * Couleurs d'aperçu (hex) utilisées par la pastille d'aperçu et par le test de contraste.
   * Pour NAME_STYLE : les extrémités du dégradé du texte (affichées sur le fond sombre de l'app).
   * Pour CARD_THEME : [fond de carte, texte].
   */
  preview?: readonly string[];
  /** Rareté affichée choisie par Maxime, hors aura. Sans elle, elle se déduit du prix ou du mode d'obtention. */
  rarity?: AuraRarity;
};

const shop = (price: number): Acquisition => ({ mode: "SHOP", price });
const retiredShop = (price: number): Acquisition => ({ mode: "SHOP", price, retired: true });
const earned = (rule: EarnRule, hint: string): Acquisition => ({ mode: "EARNED", rule, hint });

/** V07 : pièce de la Tour, à un étage précis. Étages gagnés depuis toujours sur ce serveur : une nouvelle saison n'y change rien. */
const towerReward = (floor: number): Acquisition => ({ mode: "EARNED", rule: { type: "floors", min: floor }, hint: `Étage ${floor} de la Tour`, gate: "towerCosmetics" });
/** S01 : cosmétique d'un palier du pass de la saison 1 (`SEASON_PASS_COSMETICS`, season-pass/rules.ts). */
const passReward = (tier: number): Acquisition => ({ mode: "EARNED", rule: { type: "seasonPass" }, hint: `Palier ${tier} du pass, saison\u00a01`, gate: "seasonPass" });

/** S01 : titre et bannière du thème de chaque saison à venir ; cachés tant que `SEASON_THEME_ENABLED` est éteint ou hors de leur saison. */
const SEASON_THEME_COSMETICS: readonly ProfileCosmetic[] = THEMED_SEASONS.flatMap((season) => {
  const theme = seasonTheme(season)!;
  return Object.entries(theme.pieces).map(([tier, piece]) => ({
    ...piece, preview: [...theme.colors],
    acquisition: { mode: "EARNED" as const, rule: { type: "seasonPass" as const }, hint: `Palier ${tier} du pass ${season}`, gate: "seasonPass" as const },
  }));
});

/** V07 « tous les 10 étages » après le centième : un titre par dizaine jusqu'au dernier rang (Grande Famille, étage 400). Jamais en vente. */
const TOWER_FLOOR_NAMES = [
  "Premier de cordée", "Souffle d’altitude", "Franchisseur de brumes", "Chevaucheur de vents", "Dompteur de vertige",
  "Gravisseur d’orages", "Sentinelle des cimes", "Porteur de foudre", "Funambule du vide", "Conquérant des nuées",
  "Éclaireur du firmament", "Veilleur d’aurores", "Héraut du zénith", "Tisseur d’horizons", "Pèlerin des étoiles",
  "Forgeur de constellations", "Passeur de galaxies", "Cœur de comète", "Dévoreur d’éclipses", "Astre vivant",
  "Flamme immortelle", "Colosse céleste", "Phénix des hauteurs", "Titan aux mille marches", "Mythe en marche",
  "Régent de l’infini", "Architecte des cieux", "Par-delà les dieux", "Au seuil de l’éternité", "Apothéose de la Tour",
];
const TOWER_FLOOR_TITLES: readonly ProfileCosmetic[] = TOWER_FLOOR_NAMES.map((name, index) => {
  const floor = 110 + index * 10;
  return { id: `ptitle-etage-${floor}`, kind: "PROFILE_TITLE" as const, name, description: `Titre gagné à l'étage ${floor} de la Tour.`, acquisition: towerReward(floor) };
});

/** Récompense d'un jeu complet (titre et aura), attribuée par `tcg/album-reward-service.ts`. */
const albumReward = earned({ type: "completedAlbums", min: 1 }, "Compléter à 100 % l'album d'un jeu, cartes exclusives comprises.");

/** Auras à gagner (décision de Maxime, 23/12/2026) : règles déjà utilisées par les autres cosmétiques. */
const AURA_REWARDS: Partial<Record<AuraId, Acquisition>> = {
  "aura-lucioles": earned({ type: "floors", min: 20 }, "Gagner 20 étages."),
  "aura-orage": earned({ type: "tournamentWins", min: 1 }, "Remporter un tournoi."),
  "aura-ascension": earned({ type: "seasons", min: 1 }, "Terminer une saison Tower."),
  "aura-eclipse": earned({ type: "seasons", min: 3 }, "Terminer 3 saisons Tower."),
  "aura-singularite": earned({ type: "grade", grade: "Grande Famille" }, "Atteindre le rang Grande Famille."),
  "aura-poussiere-cosmique": albumReward,
  "aura-derniere-marche": towerReward(90),
  "aura-compagnon": passReward(10),
  "aura-comete": passReward(30),
};

/** Les 27 auras (`src/lib/auras.ts`) : boutique de la semaine au prix de la rareté, ou à gagner et jamais vendues. */
const AURA_COSMETICS: readonly ProfileCosmetic[] = AURAS.map((aura) => ({
  id: aura.id, kind: "FRAME_FX", name: aura.name, description: aura.description,
  acquisition: aura.source === "SHOP"
    ? { mode: "SHOP", price: AURA_SHOP_PRICES[aura.rarity], rotationOnly: true }
    : AURA_REWARDS[aura.id] ?? earned({ type: "manual" }, "Récompense à venir, jamais en vente."),
}));

export const PROFILE_COSMETICS: readonly ProfileCosmetic[] = [
  // Couleurs et dégradés du pseudo (toutes les couleurs restent lisibles sur #101014 et #1a1a20).
  { id: "name-aurora", kind: "NAME_STYLE", name: "Aurore", description: "Dégradé vert menthe vers bleu glace.", acquisition: shop(450), preview: ["#6ee7b7", "#7dd3fc"] },
  { id: "name-sunset", kind: "NAME_STYLE", name: "Crépuscule", description: "Dégradé corail vers ambre.", acquisition: shop(450), preview: ["#fda4af", "#fcd34d"] },
  { id: "name-orchid", kind: "NAME_STYLE", name: "Orchidée", description: "Dégradé violet vers rose.", acquisition: shop(500), preview: ["#c4b5fd", "#f9a8d4"] },
  { id: "name-gold", kind: "NAME_STYLE", name: "Or des Rankers", description: "Or uni, réservé aux Rankers.", acquisition: earned({ type: "grade", grade: "Ranker" }, "Atteindre le grade Ranker."), preview: ["#fbbf24", "#fde68a"] },
  { id: "name-crimson", kind: "NAME_STYLE", name: "Rouge High Ranker", description: "Dégradé rouge clair, réservé aux High Rankers.", acquisition: earned({ type: "grade", grade: "High Ranker" }, "Atteindre le grade High Ranker."), preview: ["#fca5a5", "#f87171"] },
  { id: "name-violet", kind: "NAME_STYLE", name: "Violet Irrégulier", description: "Violet du centième étage.", acquisition: earned({ type: "grade", grade: "Irrégulier" }, "Atteindre le grade Irrégulier."), preview: ["#d8b4fe", "#c4b5fd"] },
  { id: "name-nitro", kind: "NAME_STYLE", name: "Soutien de la Tour", description: "Dégradé rose et or, exclusif aux boosters.", acquisition: { mode: "BOOSTER", hint: "Réservé aux membres qui boostent le serveur." }, preview: ["#f9a8d4", "#fcd34d"] },
  { id: "name-dream", kind: "NAME_STYLE", name: "Dégradé animé", description: "Rose, bleu et turquoise qui défilent.", acquisition: shop(600), preview: ["#ff9ceb", "#65f9ff"] },
  { id: "name-glitch", kind: "NAME_STYLE", name: "Glitch", description: "Décalage rose et cyan, comme un écran brouillé.", acquisition: shop(650), preview: ["#ffffff", "#a5f3fc"] },
  { id: "name-hologram", kind: "NAME_STYLE", name: "Hologramme", description: "Reflets irisés qui glissent en biais.", acquisition: shop(900), preview: ["#ffcdfb", "#b8e4ff"] },
  { id: "name-lagoon", kind: "NAME_STYLE", name: "Lagon", description: "Turquoise vers vert d'eau.", acquisition: shop(400), preview: ["#67e8f9", "#5eead4"] },
  { id: "name-cherry", kind: "NAME_STYLE", name: "Cerisier", description: "Rose pâle vers rose vif.", acquisition: shop(400), preview: ["#fbcfe8", "#fb7185"] },
  { id: "name-citrus", kind: "NAME_STYLE", name: "Citron vert", description: "Vert acide vers jaune.", acquisition: shop(400), preview: ["#bef264", "#fde047"] },
  { id: "name-frost", kind: "NAME_STYLE", name: "Givre", description: "Blanc bleuté cerné de froid.", acquisition: shop(500), preview: ["#ffffff", "#bae6fd"] },
  { id: "name-copper", kind: "NAME_STYLE", name: "Cuivre", description: "Métal chaud à reflet net.", acquisition: shop(550), preview: ["#fed7aa", "#e8935a"] },
  { id: "name-candy", kind: "NAME_STYLE", name: "Berlingot", description: "Rayures roses et blanches.", acquisition: shop(600), preview: ["#ffffff", "#ff9ecb"] },
  { id: "name-terminal", kind: "NAME_STYLE", name: "Terminal", description: "Vert d'écran ancien, à chasse fixe.", acquisition: shop(500), preview: ["#86efac", "#4ade80"] },
  { id: "name-rainbow", kind: "NAME_STYLE", name: "Arc-en-ciel", description: "Toutes les couleurs, en défilement.", acquisition: shop(800), preview: ["#fca5a5", "#93c5fd"] },
  { id: "name-galaxy", kind: "NAME_STYLE", name: "Galaxie", description: "Violet profond semé d'étoiles.", acquisition: shop(850), preview: ["#c4b5fd", "#f0abfc"] },
  { id: "name-neon", kind: "NAME_STYLE", name: "Néon", description: "Tube lumineux bleu.", acquisition: earned({ type: "challenges", min: 10 }, "Faire valider 10 défis."), preview: ["#e6ffff", "#68efff"] },
  { id: "name-steel", kind: "NAME_STYLE", name: "Métal poli", description: "Acier brossé à reflet net.", acquisition: earned({ type: "seasons", min: 3 }, "Terminer 3 saisons Tower."), preview: ["#f8feff", "#9fb5cf"] },
  { id: "name-fire", kind: "NAME_STYLE", name: "Feu", description: "Lettres incandescentes surmontées de flammes.", acquisition: earned({ type: "tournamentWins", min: 2 }, "Remporter 2 tournois."), preview: ["#ffe3a2", "#ff8a28"] },
  { id: "name-sparks", kind: "NAME_STYLE", name: "Étincelles", description: "Or encadré de deux étoiles qui scintillent.", acquisition: earned({ type: "floors", min: 50 }, "Gagner 50 étages."), preview: ["#fff3c4", "#ffe27c"] },
  { id: "name-summit", kind: "NAME_STYLE", name: "Lueur du Sommet", description: "Blanc nacré et rose, pour ceux qui ont fini 5 saisons.", acquisition: earned({ type: "seasons", min: 5 }, "Terminer 5 saisons Tower."), preview: ["#ffffff", "#ffb6ff"] },
  { id: "name-engraved", kind: "NAME_STYLE", name: "Pierre gravée", description: "Ton pseudo taillé dans la pierre de la Tour.", acquisition: towerReward(40), preview: ["#efe9db", "#a79f8d"] },

  // Polices du pseudo (src/app/pseudo-fonts.ts) : cumulables avec une couleur.
  { id: "font-comic", kind: "NAME_FONT", name: "Bande dessinée", description: "Lettres de couverture de comics.", acquisition: shop(400) },
  { id: "font-arcade", kind: "NAME_FONT", name: "Arcade", description: "Pixels de borne d'arcade.", acquisition: shop(550) },
  { id: "font-starship", kind: "NAME_FONT", name: "Vaisseau", description: "Lettres de tableau de bord spatial.", acquisition: shop(450) },
  { id: "font-horror", kind: "NAME_FONT", name: "Série B", description: "Lettres dégoulinantes de film d'horreur.", acquisition: shop(500) },
  { id: "font-surf", kind: "NAME_FONT", name: "Bord de mer", description: "Écriture ronde au pinceau.", acquisition: shop(400) },
  { id: "font-empire", kind: "NAME_FONT", name: "Impériale", description: "Capitales gravées dans la pierre.", acquisition: earned({ type: "seasons", min: 2 }, "Terminer 2 saisons Tower.") },
  { id: "font-marker", kind: "NAME_FONT", name: "Marqueur", description: "Écrit au feutre, à la main.", acquisition: shop(350) },
  { id: "font-retro", kind: "NAME_FONT", name: "Rétro", description: "Courbes d'enseigne des années 70.", acquisition: shop(400) },
  { id: "font-racing", kind: "NAME_FONT", name: "Circuit", description: "Lettres larges de course automobile.", acquisition: shop(450) },
  { id: "font-typewriter", kind: "NAME_FONT", name: "Machine à écrire", description: "Encre irrégulière de vieux dossier.", acquisition: shop(350) },
  { id: "font-gothic", kind: "NAME_FONT", name: "Gothique", description: "Lettres de grimoire.", acquisition: earned({ type: "challenges", min: 15 }, "Faire valider 15 défis.") },
  { id: "font-poster", kind: "NAME_FONT", name: "Affiche", description: "Capitales épaisses de grande affiche.", acquisition: shop(500) },

  // Thèmes de carte (fond sombre + texte clair, contraste ≥ 4,5:1 vérifié par test).
  { id: "card-midnight", kind: "CARD_THEME", name: "Minuit", description: "Bleu nuit profond.", acquisition: shop(400), preview: ["#12172b", "#f4f2f8"] },
  { id: "card-forest", kind: "CARD_THEME", name: "Forêt", description: "Vert sombre.", acquisition: shop(400), preview: ["#10201a", "#f4f2f8"] },
  { id: "card-ember", kind: "CARD_THEME", name: "Braise", description: "Brun rouge sombre.", acquisition: shop(400), preview: ["#25140f", "#f4f2f8"] },
  { id: "card-tower", kind: "CARD_THEME", name: "Étages de la Tour", description: "Pierre violette, gagnée avec 10 étages.", acquisition: earned({ type: "floors", min: 10 }, "Gagner 10 étages."), preview: ["#1d1a2b", "#f4f2f8"] },
  { id: "card-vault", kind: "CARD_THEME", name: "Salle des coffres", description: "Un mur de coffres et sa porte blindée entrouverte sur l'or.", acquisition: towerReward(60), preview: ["#262a35", "#f4f2f8"] },

  // Anciens cadres animés. Plus aucun en vente (décision de Maxime, décembre 2026) : les acheteurs gardent les leurs, les cadres
  // gagnés ou de soutien restent acquis. Les auras les remplacent.
  { id: "frame-pulse", kind: "FRAME_FX", name: "Pulsation", description: "Anneau lumineux qui pulse doucement.", acquisition: retiredShop(600) },
  { id: "frame-orbit", kind: "FRAME_FX", name: "Orbite", description: "Anneau dégradé en rotation lente.", acquisition: retiredShop(700) },
  { id: "frame-champion", kind: "FRAME_FX", name: "Champion", description: "Anneau doré, gagné en remportant un tournoi.", acquisition: earned({ type: "tournamentWins", min: 1 }, "Remporter un tournoi."), },
  { id: "frame-nitro", kind: "FRAME_FX", name: "Cadre Soutien", description: "Anneau rose et or, exclusif aux boosters.", acquisition: { mode: "BOOSTER", hint: "Réservé aux membres qui boostent le serveur." } },
  ...AURA_COSMETICS,
  ...SEASON_THEME_COSMETICS,

  // Bannières animées (dégradés CSS : aucune URL, aucun média). Plus aucune en vente (décision de Maxime, décembre 2026) :
  // les joueurs importent la leur ; les acheteurs gardent celles-ci.
  { id: "banner-aurora", kind: "BANNER_FX", name: "Aurore boréale", description: "Dégradé vert et bleu qui ondule.", acquisition: retiredShop(600) },
  { id: "banner-nebula", kind: "BANNER_FX", name: "Nébuleuse", description: "Dégradé violet et rose qui dérive.", acquisition: retiredShop(600) },
  { id: "banner-season", kind: "BANNER_FX", name: "Saison accomplie", description: "Dégradé or, gagné en terminant une saison Tower.", acquisition: earned({ type: "seasons", min: 1 }, "Terminer une saison Tower.") },

  // Effets.
  { id: "fx-shine", kind: "EFFECT", name: "Brillance", description: "Reflet qui traverse le pseudo.", acquisition: shop(500) },
  { id: "fx-flames", kind: "EFFECT", name: "Flammes", description: "Lueur de flammes sous la carte.", acquisition: shop(800) },
  { id: "fx-sparkles", kind: "EFFECT", name: "Particules", description: "Petites particules qui montent.", acquisition: shop(800) },
  { id: "fx-flames-ranker", kind: "EFFECT", name: "Flammes de Ranker", description: "Flammes dorées, gagnées avec 30 étages.", acquisition: earned({ type: "floors", min: 30 }, "Gagner 30 étages.") },
  { id: "fx-wind", kind: "EFFECT", name: "Vent d'altitude", description: "Rafales au-dessus d'une mer de nuages.", acquisition: towerReward(80) },
  { id: "fx-confetti", kind: "EFFECT", name: "Confettis", description: "Papiers et serpentins qui retombent autour de toi.", acquisition: passReward(20), rarity: "LEGENDARY" },

  // Titres sous le pseudo.
  { id: "ptitle-climber", kind: "PROFILE_TITLE", name: "Grimpeur", description: "Titre gagné avec 10 étages.", acquisition: earned({ type: "floors", min: 10 }, "Gagner 10 étages.") },
  { id: "ptitle-challenger", kind: "PROFILE_TITLE", name: "Relève-défis", description: "Titre gagné avec 5 défis validés.", acquisition: earned({ type: "challenges", min: 5 }, "Faire valider 5 défis.") },
  { id: "ptitle-veteran", kind: "PROFILE_TITLE", name: "Vétéran de saison", description: "Titre gagné avec 2 saisons terminées.", acquisition: earned({ type: "seasons", min: 2 }, "Terminer 2 saisons Tower.") },
  { id: "ptitle-champion", kind: "PROFILE_TITLE", name: "Champion de tournoi", description: "Titre gagné avec 3 tournois remportés.", acquisition: earned({ type: "tournamentWins", min: 3 }, "Remporter 3 tournois.") },
  { id: "ptitle-album", kind: "PROFILE_TITLE", name: "Maître de l'album", description: "Titre gagné en complétant l'album d'un jeu.", acquisition: albumReward },
  { id: "ptitle-supporter", kind: "PROFILE_TITLE", name: "Soutien de la Tour", description: "Titre exclusif aux boosters.", acquisition: { mode: "BOOSTER", hint: "Réservé aux membres qui boostent le serveur." } },
  { id: "ptitle-collector", kind: "PROFILE_TITLE", name: "Collectionneur", description: "Titre de la boutique XP.", acquisition: shop(300) },
  { id: "ptitle-last-game", kind: "PROFILE_TITLE", name: "Dernière partie, promis", description: "Titre à acheter en boutique.", acquisition: shop(300) },
  { id: "ptitle-popcorn", kind: "PROFILE_TITLE", name: "Roi du pop-corn", description: "Titre à acheter en boutique.", acquisition: shop(200) },
  { id: "ptitle-couch-sniper", kind: "PROFILE_TITLE", name: "Sniper du canapé", description: "Titre à acheter en boutique.", acquisition: shop(300) },
  { id: "ptitle-chaos", kind: "PROFILE_TITLE", name: "Maître du chaos", description: "Titre à acheter en boutique.", acquisition: shop(400) },
  { id: "ptitle-voice", kind: "PROFILE_TITLE", name: "Pilier du vocal", description: "Titre à acheter en boutique.", acquisition: shop(250) },
  { id: "ptitle-loot", kind: "PROFILE_TITLE", name: "Chasseur de butin", description: "Titre à acheter en boutique.", acquisition: shop(300) },
  { id: "ptitle-lucky", kind: "PROFILE_TITLE", name: "Porte-bonheur", description: "Titre à acheter en boutique.", acquisition: shop(250) },
  { id: "ptitle-healer", kind: "PROFILE_TITLE", name: "Soigneur attitré", description: "Titre à acheter en boutique.", acquisition: shop(300) },
  { id: "ptitle-shield", kind: "PROFILE_TITLE", name: "Bouclier humain", description: "Titre à acheter en boutique.", acquisition: shop(300) },
  { id: "ptitle-explorer", kind: "PROFILE_TITLE", name: "Explorateur", description: "Titre à acheter en boutique.", acquisition: shop(250) },
  { id: "ptitle-pause", kind: "PROFILE_TITLE", name: "Pro de la pause", description: "Titre à acheter en boutique.", acquisition: shop(200) },
  { id: "ptitle-legend", kind: "PROFILE_TITLE", name: "Légende locale", description: "Titre à acheter en boutique.", acquisition: shop(500) },
  { id: "ptitle-regular", kind: "PROFILE_TITLE", name: "Habitué de la Tour", description: "Titre gagné avec 15 étages.", acquisition: earned({ type: "floors", min: 15 }, "Gagner 15 étages.") },
  { id: "ptitle-wayfarer", kind: "PROFILE_TITLE", name: "Arpenteur des étages", description: "Titre gagné avec 25 étages.", acquisition: earned({ type: "floors", min: 25 }, "Gagner 25 étages.") },
  { id: "ptitle-clouds", kind: "PROFILE_TITLE", name: "Au-dessus des nuages", description: "Titre gagné avec 75 étages.", acquisition: earned({ type: "floors", min: 75 }, "Gagner 75 étages.") },
  { id: "ptitle-unstoppable", kind: "PROFILE_TITLE", name: "Inarrêtable", description: "Titre gagné avec 20 défis validés.", acquisition: earned({ type: "challenges", min: 20 }, "Faire valider 20 défis.") },
  { id: "ptitle-memory", kind: "PROFILE_TITLE", name: "Mémoire de la Tour", description: "Titre gagné avec 4 saisons terminées.", acquisition: earned({ type: "seasons", min: 4 }, "Terminer 4 saisons Tower.") },
  { id: "ptitle-unbeaten", kind: "PROFILE_TITLE", name: "Invaincu", description: "Titre gagné avec 5 tournois remportés.", acquisition: earned({ type: "tournamentWins", min: 5 }, "Remporter 5 tournois.") },

  // Titres en duo (R09) : gagnés à deux, jamais en vente.
  ...FRIEND_TIERS.flatMap((tier): ProfileCosmetic[] => (tier.titleId === null ? [] : [{
    id: tier.titleId, kind: "PROFILE_TITLE", name: { "ptitle-duo-compagnons": "Bon compagnon", "ptitle-duo-binome": "Binôme de choc", "ptitle-duo-inseparables": "Inséparable" }[tier.titleId],
    description: `Titre en duo : ${tier.min} soirées avec un même ami.`,
    acquisition: earned({ type: "duoEvenings", min: tier.min }, `Jouer ${tier.min} soirées avec un même ami.`),
  }])),

  // Effets d'entrée (une seule animation à l'ouverture de la carte).
  { id: "entrance-fade", kind: "ENTRANCE", name: "Fondu", description: "La carte apparaît en fondu.", acquisition: shop(300) },
  { id: "entrance-rise", kind: "ENTRANCE", name: "Montée", description: "La carte monte doucement.", acquisition: shop(350) },
  { id: "entrance-glow", kind: "ENTRANCE", name: "Halo", description: "Un halo accompagne l'apparition.", acquisition: shop(400) },
  { id: "entrance-lift", kind: "ENTRANCE", name: "Ascenseur", description: "La carte arrive à l'étage et ses portes s'ouvrent.", acquisition: towerReward(70) },

  // Les 30 titres d'étage ferment la liste : les titres en vente ou proches passent devant (#1158).
  ...TOWER_FLOOR_TITLES,
];

/** Titres d'étage à taire : parmi ceux qui restent à gagner, seul le prochain est annoncé (#1158). */
export function farFloorTitleIds(owned: ReadonlySet<string>): ReadonlySet<string> {
  return new Set(TOWER_FLOOR_TITLES.filter(({ id }) => !owned.has(id)).slice(1).map(({ id }) => id));
}

const BY_ID = new Map(PROFILE_COSMETICS.map((item) => [item.id, item]));

export function getProfileCosmetic(id: string | null | undefined): ProfileCosmetic | null {
  return id ? BY_ID.get(id) ?? null : null;
}

/** Retiré de la vente : ni affiché à l'achat, ni achetable ; la possession existante ne change pas. */
export function isRetiredFromShop(item: Pick<ProfileCosmetic, "acquisition">): boolean {
  return item.acquisition.mode === "SHOP" && item.acquisition.retired === true;
}

/** Vendu par la boutique de la semaine seulement (les auras). */
export function isRotationOnly(item: Pick<ProfileCosmetic, "acquisition">): boolean {
  return item.acquisition.mode === "SHOP" && item.acquisition.rotationOnly === true;
}

/** Gagné, mais aucun mécanisme ne l'attribue encore : à ne pas promettre à qui ne l'a pas. */
export function isAwaitingRule(item: Pick<ProfileCosmetic, "acquisition">): boolean {
  return item.acquisition.mode === "EARNED" && item.acquisition.rule.type === "manual";
}

type ProfileShopItem = { id: string; kind: ProfileCosmeticKind; name: string; price: number };

/** Éléments en vente dans la boutique de la SEMAINE : ceux de la boutique permanente, plus les auras. */
export function profileRotationItems(): ProfileShopItem[] {
  return PROFILE_COSMETICS.flatMap((item) =>
    item.acquisition.mode === "SHOP" && !isRetiredFromShop(item) ? [{ id: item.id, kind: item.kind, name: item.name, price: item.acquisition.price }] : [],
  );
}

/** Éléments EN VENTE dans la boutique XP permanente, issus de la personnalisation : sans les auras. */
export function profileShopItems(): ProfileShopItem[] {
  return profileRotationItems().filter((item) => !isRotationOnly(BY_ID.get(item.id)!));
}

/** Prix en XP dans la boutique permanente, `null` si l'élément n'y est pas achetable (gagné, booster, retiré, boutique de la semaine ou inconnu). */
export function profileShopPrice(id: string): number | null {
  const item = getProfileCosmetic(id);
  return item?.acquisition.mode === "SHOP" && !isRetiredFromShop(item) && !isRotationOnly(item) ? item.acquisition.price : null;
}

// ─── Obtention par événement ────────────────────────────────────────────────

export type EarnProgress = {
  floors: bigint | number;
  grade: EarnGrade;
  seasonsCompleted: number;
  tournamentWins: number;
  challengesValidated: number;
  /** Absent hors de tcg/album-reward-service.ts : la synchronisation générale n'attribue jamais une récompense d'album. */
  completedAlbums?: number;
  /** Jamais fourni par la synchronisation générale : un titre en duo ne vient que de la carte d'amitié. */
  duoEvenings?: number;
};


export function ruleSatisfied(rule: EarnRule, progress: EarnProgress): boolean {
  switch (rule.type) {
    case "floors":
      return BigInt(progress.floors) >= BigInt(rule.min);
    case "grade":
      return compareTowerRanks(progress.grade, rule.grade) >= 0;
    case "seasons":
      return progress.seasonsCompleted >= rule.min;
    case "tournamentWins":
      return progress.tournamentWins >= rule.min;
    case "challenges":
      return progress.challengesValidated >= rule.min;
    case "completedAlbums":
      return (progress.completedAlbums ?? 0) >= rule.min;
    case "duoEvenings":
      return (progress.duoEvenings ?? 0) >= rule.min;
    case "seasonPass":
    case "manual":
      return false;
  }
}

/** Clés gagnées pour une progression donnée (fonction pure ; l'attribution en base est dans profile-customization.ts). */
export function earnedKeysFor(progress: EarnProgress): string[] {
  return PROFILE_COSMETICS.flatMap((item) =>
    item.acquisition.mode === "EARNED" && ruleSatisfied(item.acquisition.rule, progress) ? [item.id] : [],
  );
}

// ─── Vitrine de badges ───────────────────────────────────────────────────────

export const SHOWCASE_MIN = 3;
export const SHOWCASE_MAX = 6;

/** Vitrine valide : vide (désactivée) ou 3 à 6 identifiants distincts. */
export function validateShowcaseSize(ids: readonly string[]): "ok" | "too_few" | "too_many" | "duplicate" {
  if (new Set(ids).size !== ids.length) return "duplicate";
  if (ids.length === 0) return "ok";
  if (ids.length < SHOWCASE_MIN) return "too_few";
  if (ids.length > SHOWCASE_MAX) return "too_many";
  return "ok";
}

/**
 * Personnalisation du profil. OFF par défaut : actif seulement si la valeur vaut exactement `true`.
 * Éteint : aucune requête n'est faite, la boutique garde ses 7 éléments et les profils s'affichent comme avant.
 */
export function isProfileCustomizationEnabled(): boolean {
  return process.env.PROFILE_CUSTOMIZATION_ENABLED === "true";
}

// ─── Contraste (accessibilité) ───────────────────────────────────────────────

function channel(value: number) {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
function luminance(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}
/** Rapport de contraste WCAG entre deux couleurs `#rrggbb`. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
