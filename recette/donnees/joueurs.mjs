// Les comptes fictifs de la recette. Les identifiants Discord ont la bonne forme mais n'existent pas.
const id = (n) => `1000000000000001${String(n).padStart(2, "0")}`;
/** Le même identifiant doit figurer dans ADMIN_DISCORD_IDS de l'appli lancée. */
export const ADMIN_DISCORD = process.env.GN_ADMIN_ID || id(0);
/** Serveur Discord principal : même valeur que DISCORD_BOT_GUILD_ID et TOWER_DISCORD_GUILD_ID de l'appli. */
export const SERVEUR_DISCORD = process.env.GN_GUILD_ID || "900000000000000001";
export const SERVEUR2_DISCORD = "900000000000000002";
export const SERVEUR2 = "recette-voisin";

const habitue = (cle, n, nom, couleur) => ({ cle, id: `r-${cle}`, discordId: id(n), nom, couleur, genre: "habitué" });
export const JOUEURS = [
  { cle: "admin", id: "r-admin", discordId: ADMIN_DISCORD, nom: "Admin Recette", couleur: "#f59e0b", genre: "administrateur" },
  habitue("zephyr", 1, "Zéphyr", "#8b5cf6"),
  habitue("melodie", 2, "Mélodie", "#fb7185"),
  habitue("slime", 3, "Slime", "#49ddb6"),
  habitue("yuichiro", 4, "Yuichiro", "#589aff"),
  habitue("kenan", 5, "Kenan", "#fa6e73"),
  habitue("nox", 6, "Nox", "#a78bfa"),
  habitue("perle", 7, "Perle", "#f9a8d4"),
  habitue("orion", 8, "Orion", "#38bdf8"),
  habitue("fantine", 9, "Fantine", "#facc15"),
  habitue("gaspard", 10, "Gaspard de la Très Longue Épée", "#4ade80"),
  habitue("lupin", 11, "Lupin", "#94a3b8"),
  habitue("cobalt", 12, "Cobalt", "#2563eb"),
  { cle: "neuf", id: "r-neuf", discordId: id(13), nom: "Tout Neuf", genre: "nouveau" },
  { cle: "parti", id: "r-parti", discordId: id(14), nom: "Déjà Parti", couleur: "#64748b", genre: "parti" },
  { cle: "masque", id: "r-masque", discordId: id(15), nom: "Masqué", couleur: "#475569", genre: "masqué" },
  { cle: "seul", id: "r-seul", discordId: id(16), nom: "Sans Serveur", genre: "sans serveur" },
  { cle: "voisin", id: "r-voisin", discordId: id(17), nom: "Voisine", couleur: "#22c55e", genre: "autre serveur" },
];
export const joueur = (cle) => {
  const j = JOUEURS.find((x) => x.cle === cle);
  if (!j) throw new Error(`Joueur inconnu : ${cle}`);
  return j;
};
