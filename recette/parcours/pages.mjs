// Pages qui dépendent d'un interrupteur : tout éteint, elles n'existent pas.
import { allume } from "./commun.mjs";

const V6 = ["V6_ENABLED", "NEW_DESIGN_ENABLED"];
/** [adresse, interrupteurs nécessaires, compte (Zéphyr par défaut)] */
export const PAGES = [
  ["/cartes", ["TCG_ENABLED"]], ["/cartes/album", ["TCG_ENABLED"]], ["/cartes/atelier", ["TCG_ENABLED", "TCG_USAGES_ENABLED"]],
  ["/cartes/echanges", ["TCG_ENABLED", "CARD_TRADES_ENABLED", "POTES_FRIENDS_ENABLED", ...V6]], ["/cartes/calendrier", ["TCG_ENABLED", "CARD_EXTRAS_ENABLED", ...V6]],
  ["/missions", ["MISSIONS_ENABLED"]], ["/pass", ["SEASON_PASS_ENABLED", ...V6]], ["/factions", ["FACTION_WAR_ENABLED", ...V6]], ["/idees", ["IDEA_BOX_ENABLED", ...V6]],
  ["/bilan", ["YEAR_RECAP_ENABLED", ...V6]], ["/assistant", ["ASSISTANT_ENABLED"]], ["/mini-jeux", ["MINI_GAMES_ENABLED"]], ["/mini-jeux/quiz", ["MINI_GAMES_ENABLED"]],
  ["/mini-jeux/duel", ["MINI_GAMES_ENABLED", "TCG_ENABLED", "POTES_FRIENDS_ENABLED"]], ["/notifications", ["NOTIFICATION_CENTER_ENABLED"]], ["/ce-soir", ["WHO_PLAYS_TONIGHT_ENABLED"]],
  ["/projets", ["PROJECT_ORGANIZER_ENABLED"]], ["/serveurs", ["COMMUNITY_PICKER_ENABLED"]], ["/soutiens", ["DISCORD_BOOSTERS_ENABLED"]], ["/apparence", ["NEW_DESIGN_ENABLED"]],
  ["/profil/compte", ["ACCOUNT_DELETION_ENABLED"]], ["/profil/personnalisation", ["PROFILE_CUSTOMIZATION_ENABLED"]], ["/tower/hall-of-fame", ["TOWER_CHALLENGES_ENABLED", "TOWER_SEASON_AWARDS_ENABLED"]],
  ["/profil/lore/cimetiere", ["COMMUNITY_GAME_GRAVEYARD_ENABLED"]], ["/profil/lore/expressions", ["COMMUNITY_EXPRESSIONS_ENABLED"]], ["/profil/lore/sondages", ["COMMUNITY_QUICK_POLLS_ENABLED"]],
  ["/bibliotheque/plateformes", ["GAME_PLATFORMS_ENABLED"]], ["/confidentialite", ["LEGAL_PAGES_ENABLED"]], ["/mentions-legales", ["LEGAL_PAGES_ENABLED"]], ["/conditions", ["LEGAL_PAGES_ENABLED"]],
  ["/admin/tower-irregular", ["TOWER_CHALLENGES_ENABLED", "TOWER_IRREGULAR_GRANTS_ENABLED"], "admin"], ["/admin/tower-propositions", ["TOWER_CHALLENGES_ENABLED", "TOWER_CHALLENGE_PROPOSALS_ENABLED"], "admin"], ["/admin/echanges", ["TCG_ENABLED", "CARD_TRADES_ENABLED", "POTES_FRIENDS_ENABLED"], "admin"], ["/admin/roles-discord", ["DISCORD_RANK_ROLES_ENABLED"], "admin"], ["/admin/tableau-de-bord", ["ADMIN_DASHBOARD_V2_ENABLED"], "admin"],
];
/** Garde les pages ouvertes avec les interrupteurs de l'appli en marche. */
export const ouvertes = (adresses) => adresses.filter((x) => { const p = PAGES.find(([y]) => y === x); return !p || allume(...p[1]); });
