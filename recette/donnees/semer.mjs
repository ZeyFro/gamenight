// Jeu de données réaliste et rejouable de la recette. Tout est calculé depuis « maintenant » : même instant, mêmes données.
//   DATABASE_URL=postgresql://…@127.0.0.1:55600/gamenight_recette [GN_CODE=<checkout>] [GN_MAINTENANT=<ISO>] node recette/donnees/semer.mjs
// Remet à zéro TOUTES les tables de la base (sauf l'historique des migrations), puis les remplit.
import { existsSync } from "node:fs";
import { CODE, exiger, HEURE, JOUR, cleSemaine, heureMur, jourParis, minuitParis, ouvrirBase, schemaConnu } from "./base.mjs";
import { JOUEURS, SERVEUR2, SERVEUR2_DISCORD, SERVEUR_DISCORD } from "./joueurs.mjs";

const db = ouvrirBase();
const connu = schemaConnu();
const { Prisma } = exiger("@prisma/client");
const enums = new Map(Prisma.dmmf.datamodel.models.flatMap((m) => m.fields.filter((c) => c.kind === "enum").map((c) => [`${m.name[0].toLowerCase()}${m.name.slice(1)}.${c.name}`, new Set(Prisma.dmmf.datamodel.enums.find((e) => e.name === c.type).values.map((v) => v.name))])));
const ignore = new Set();
const compte = {};

/** Écrit des lignes en laissant de côté les tables et colonnes que ce checkout ne connaît pas. */
/** Valeur d'une liste fermée (enum) inconnue du code testé : la ligne est ignorée. */
const valeurConnue = (modele, champ, valeur) => {
  const liste = enums.get(`${modele}.${champ}`);
  return !liste || typeof valeur !== "string" || liste.has(valeur) || !ignore.add(`valeur ${modele}.${champ} = ${valeur}`);
};
async function creer(modele, lignes) {
  const champs = connu.get(modele);
  if (!champs) return void ignore.add(`table ${modele}`);
  const data = [lignes].flat().filter((ligne) => Object.entries(ligne).every(([cle, v]) => valeurConnue(modele, cle, v))).map((ligne) => Object.fromEntries(Object.entries(ligne).filter(([cle]) => champs.has(cle) || !ignore.add(`colonne ${modele}.${cle}`))));
  try {
    compte[modele] = (compte[modele] ?? 0) + (await db[modele].createMany({ data })).count;
  } catch (erreur) {
    if (!["P2021", "P2022"].includes(erreur.code)) throw erreur;
    ignore.add(`table ${modele} (absente de la base : migrations incomplètes)`);
  }
}

async function semer() {
  const maintenant = process.env.GN_MAINTENANT ? new Date(process.env.GN_MAINTENANT) : new Date();
  if (Number.isNaN(+maintenant)) throw new Error("GN_MAINTENANT illisible.");
  const ilYA = (jours, heures = 0) => new Date(+maintenant - jours * JOUR - heures * HEURE);
  const aujourdhui = jourParis(maintenant);
  const debutMois = minuitParis(`${aujourdhui.slice(0, 7)}-01`);
  const murAujourdhui = Date.parse(`${aujourdhui}T00:00:00Z`);
  const mur = (jours, heure, minute = 0) => new Date(murAujourdhui + jours * JOUR + heure * HEURE + minute * 60_000);
  const reel = (dateMur) => new Date(+dateMur - (+heureMur(dateMur) - +dateMur));
  const ancien = ilYA(120);

  // L'appli garde en mémoire l'identifiant du serveur par défaut : on conserve celui de la base.
  const C = (await db.community.findUnique({ where: { slug: "default" }, select: { id: true } }))?.id ?? "recette-principal";
  const tables = await db.$queryRaw`SELECT quote_ident(tablename) AS nom FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (!tables.length) throw new Error("Base sans table : lancer d'abord `prisma migrate deploy`.");
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => t.nom).join(", ")} RESTART IDENTITY CASCADE`);
  // Verrous des tâches planifiées, créés une fois par les migrations : sans eux, les rappels sont refusés.
  await creer("cronLock", ["reminders", "retention-cleanup", "wishlist-price-alerts"].map((name) => ({ name })));

  // ── Serveurs et joueurs ────────────────────────────────────────────────────────────────────────────────────────
  await creer("community", [
    { id: C, slug: "default", name: "GameNight Recette", status: "ACTIVE", discordGuildId: SERVEUR_DISCORD, activatedAt: ancien, createdAt: ancien,
      fairPlayCharter: "On joue pour s'amuser : respect et bonne humeur.", communityTeamsEnabled: true, towerChallengesEnabled: true, playerClassifiedsEnabled: true, freeGamesEnabled: true, groupPurchasePlansEnabled: true },
    { id: SERVEUR2, slug: "voisin", name: "Serveur Voisin", status: "ACTIVE", discordGuildId: SERVEUR2_DISCORD, activatedAt: ancien, createdAt: ancien, communityTeamsEnabled: true, towerChallengesEnabled: true },
  ]);
  const sansServeur = (j) => j.genre === "sans serveur";
  await creer("user", JOUEURS.map((j, i) => ({
    id: j.id, discordId: j.discordId, discordName: j.nom, ...(j.couleur && { color: j.couleur, colorCustomized: true }),
    createdAt: j.genre === "nouveau" ? ilYA(0, 1) : ancien, onboardingCompleted: j.genre !== "nouveau",
    steamId64: ["habitué", "administrateur"].includes(j.genre) ? `765611900000000${j.discordId.slice(-2)}` : null, steamPublic: j.genre === "habitué",
    activeCommunityId: sansServeur(j) || j.genre === "parti" ? null : j.genre === "autre serveur" ? SERVEUR2 : C,
    availablePlatforms: i % 2 ? ["PC"] : ["PC", "PLAYSTATION"], microphoneAvailable: j.genre === "nouveau" ? null : i % 3 !== 0,
  })));
  await creer("membership", [
    ...JOUEURS.filter((j) => !sansServeur(j) && j.genre !== "autre serveur").map((j) => ({
      communityId: C, userId: j.id, role: j.cle === "admin" ? "ADMIN" : "MEMBER", status: j.genre === "parti" ? "LEFT" : "ACTIVE",
      joinedAt: j.genre === "nouveau" ? ilYA(0, 1) : ancien, leftAt: j.genre === "parti" ? ilYA(10) : null,
    })),
    { communityId: SERVEUR2, userId: "r-voisin", role: "OWNER", joinedAt: ancien },
    { communityId: SERVEUR2, userId: "r-orion", joinedAt: ilYA(60) },
  ]);
  await creer("userProfileVisibility", { userId: "r-masque", visibility: "HIDDEN" });
  const H = JOUEURS.filter((j) => j.genre === "habitué").map((j) => j.id); // 12 habitués ; H[0] = Zéphyr
  const [zephyr, melodie, slime, yuichiro, kenan, nox, perle, orion, fantine, gaspard, lupin, cobalt] = H;

  // ── Jeux, bibliothèques, disponibilités ────────────────────────────────────────────────────────────────────────
  const JEUX = [["drg", "Deep Rock Galactic", 548430, 4], ["valheim", "Valheim", 892970, 10], ["minecraft", "Minecraft", null, 20], ["amongus", "Among Us", 945360, 15], ["rocket", "Rocket League", 252950, 8], ["stardew", "Stardew Valley", 413150, 4], ["helldivers", "Helldivers 2", 553850, 4], ["fallguys", "Fall Guys", 1097150, 4]];
  const jeu = (i) => ({ id: `r-jeu-${JEUX[i % JEUX.length][0]}`, name: JEUX[i % JEUX.length][1] });
  await creer("game", JEUX.map(([cle, name, steamAppId, maxPlayers]) => ({ id: `r-jeu-${cle}`, name, source: steamAppId ? "STEAM" : "MANUAL", steamAppId, isCoop: true, minPlayers: 1, maxPlayers, addedById: zephyr, createdAt: ancien, platforms: ["PC"], crossplay: true, igdbNotFoundAt: maintenant })));
  await creer("userGame", H.flatMap((userId, i) => JEUX.filter((_, g) => g < 2 || (i + g) % 3 !== 0).map(([cle]) => ({ userId, gameId: `r-jeu-${cle}`, owned: true }))));
  await creer("weeklyAvailability", [...H, "r-admin"].flatMap((userId, i) => [1 + (i % 5), 5, 6].map((dayOfWeek, n) => ({ id: `r-dispo-${i}-${n}`, userId, dayOfWeek, startTime: "20:00", endTime: "23:30" }))));
  await creer("availabilityOverride", [{ userId: zephyr, date: mur(3, 0), available: false }, { userId: melodie, date: mur(4, 0), available: true, startTime: "18:00", endTime: "22:00" }]);
  await creer("tierlistEntry", ["S", "A", "B", "C", "D"].map((tier, i) => ({ userId: zephyr, gameId: jeu(i).id, tier })));
  await creer("gameWishlist", [2, 5, 6].map((g, i) => ({ id: `r-envie-${i}`, communityId: C, gameId: jeu(g).id, proposedById: H[i + 1], reason: "À essayer à plusieurs" })));
  await creer("gameWishlistVote", [{ wishlistId: "r-envie-0", userId: kenan, interested: true }, { wishlistId: "r-envie-0", userId: nox, interested: false }]);

  // ── Potes, demandes, blocage ───────────────────────────────────────────────────────────────────────────────────
  const paire = (a, b) => [a, b].sort().join(":");
  const amitie = (a, b, status = "ACCEPTED") => ({ requesterId: a, addresseeId: b, status, pairKey: paire(a, b), createdAt: ilYA(40), respondedAt: status === "PENDING" ? null : ilYA(39) });
  await creer("friendship", [
    ...[melodie, slime, kenan, perle, orion].map((b) => amitie(zephyr, b)), amitie(melodie, slime), amitie(melodie, kenan), amitie(slime, cobalt), amitie(perle, orion), amitie(nox, fantine), amitie(kenan, nox),
    amitie(yuichiro, zephyr, "PENDING"), amitie(zephyr, nox, "PENDING"), amitie(lupin, zephyr, "DECLINED"),
  ]);
  await creer("poteFavorite", { ownerId: zephyr, targetId: melodie });
  await creer("userBlock", { blockerId: fantine, blockedId: lupin, createdAt: ilYA(12) });

  // ── Familles ───────────────────────────────────────────────────────────────────────────────────────────────────
  const familles = [
    { id: "r-renards", name: "Les Renards", emblem: "🦊", color: "#ff8844", membres: [zephyr, slime, perle, cobalt] },
    { id: "r-loups", name: "Les Loups", emblem: "🐺", color: "#4488ff", membres: [melodie, yuichiro, orion] },
    { id: "r-hiboux", name: "Les Hiboux de la Nuit", emblem: "🌙", color: "#a855f7", membres: [kenan, nox, fantine] },
  ];
  await creer("communityTeam", familles.map((f, i) => ({ id: f.id, communityId: C, createdById: f.membres[0], captainId: f.membres[0], name: f.name, description: "Une famille de la recette, ouverte à la bonne humeur.", platform: "PC", maxMembers: 6, isRecruiting: true, recruitmentMode: ["OPEN", "INVITE_ONLY", "APPLICATION"][i], color: f.color, emblem: f.emblem, createdAt: ancien })));
  await creer("communityTeamMember", familles.flatMap((f) => f.membres.map((userId) => ({ communityId: C, teamId: f.id, userId, joinedAt: ilYA(90) }))));
  await creer("teamApplication", { id: "r-candidature", communityId: C, teamId: "r-hiboux", applicantId: gaspard, message: "Je joue presque tous les soirs, je peux venir ?", createdAt: ilYA(1) });
  await creer("communityTeamInvitation", { id: "r-invitation-famille", communityId: C, teamId: "r-loups", inviteeId: lupin, invitedById: melodie, invitedAt: ilYA(1), expiresAt: ilYA(-6) });
  await creer("teamChallenge", { id: "r-defi-familles", communityId: C, challengerTeamId: "r-renards", opponentTeamId: "r-loups", proposedById: zephyr, gameName: "Rocket League", message: "Vendredi, on règle ça ?", expiresAt: ilYA(-5), createdAt: ilYA(1), updatedAt: ilYA(1) });

  // ── Soirées ────────────────────────────────────────────────────────────────────────────────────────────────────
  const registre = []; // tout le registre d'XP : les soldes en sont la somme exacte
  const gain = (userId, reason, sourceId, amount, createdAt, communityId = C) => { if (valeurConnue("xpEvent", "reason", reason)) registre.push({ communityId, userId, reason, sourceId, amount, createdAt }); };
  const soirees = [], invitations = [], presences = [], resultats = [], propositions = [], votes = [];
  const soiree = (id, createdById, date, status, plus = {}, invites = []) => {
    soirees.push({ id, createdById, date, status, communityId: C, createdAt: new Date(Math.min(+reel(date) - 3 * JOUR, +ilYA(0, 2))), visibility: "PRIVATE", ...plus });
    for (const userId of invites) invitations.push({ sessionId: id, userId, invitedById: createdById });
  };
  for (let i = 0; i < 22; i++) {
    // Les 6 plus récentes tiennent dans les 12 derniers jours, les autres remontent sur 4 mois.
    const date = mur(i < 6 ? -(1 + i * 2) : -(12 + (i - 5) * 6), 21), id = `r-passee-${String(i).padStart(2, "0")}`;
    const groupe = [0, 1, 2, 3].slice(0, 3 + (i % 2)).map((k) => H[(i % 3 === 0 ? k : i + k * 2) % 9]);
    const joues = [...new Set(groupe)], g = jeu(i), fin = new Date(+reel(date) + 3 * HEURE);
    soiree(id, joues[0], date, "DONE", { name: i % 4 ? null : `Soirée ${g.name}`, decidedGameId: g.id, visibility: i % 3 ? "PRIVATE" : "PUBLIC", superlativeVotingClosed: true }, joues.slice(1));
    joues.forEach((userId, rang) => {
      presences.push({ sessionId: id, communityId: C, userId, present: true, createdAt: fin });
      resultats.push({ sessionId: id, communityId: C, userId, placement: rang + 1, gameId: g.id, gameName: g.name, sessionDate: date, createdAt: fin });
      gain(userId, "PARTICIPATE", id, 20, fin);
      gain(userId, "SESSION_VALIDATED_BONUS", id, rang === 0 ? 90 : 60, fin);
    });
    gain(joues[0], "CREATE_SESSION", id, 30, new Date(+reel(date) - 3 * JOUR));
  }
  soiree("r-vote-publique", zephyr, mur(2, 21), "VOTING", { name: "On joue à quoi ?", votingDeadline: mur(2, 15), visibility: "PUBLIC" }, [melodie, slime, kenan, perle]);
  soiree("r-vote-privee", melodie, mur(5, 20, 30), "VOTING", { votingDeadline: mur(5, 12) }, [zephyr, slime]);
  soiree("r-prevue-demain", zephyr, mur(1, 21), "SCHEDULED", { name: "Forage de demain", decidedGameId: jeu(0).id }, [melodie, slime, orion]);
  soiree("r-candidature", kenan, mur(4, 21), "SCHEDULED", { name: "Raid sur candidature", decidedGameId: jeu(6).id, visibility: "APPLICATION", attendanceCapacity: 4 }, [nox]);
  soiree("r-publique", perle, mur(6, 20), "SCHEDULED", { name: "Ouverte à tous", decidedGameId: jeu(3).id, visibility: "PUBLIC" }, [cobalt]);
  soiree("r-a-finir", zephyr, mur(-1, 20), "SCHEDULED", { name: "À clôturer", decidedGameId: jeu(1).id }, [melodie, perle]);
  soiree("r-annulee", slime, mur(3, 21), "CANCELLED", { name: "Finalement non", decidedGameId: jeu(4).id }, [zephyr]);
  soiree("r-annulee-passee", nox, mur(-3, 21), "CANCELLED", { decidedGameId: jeu(5).id }, [kenan]);
  soiree("r-voisine", "r-voisin", mur(2, 21), "VOTING", { name: "Secret du serveur voisin", votingDeadline: mur(2, 12), visibility: "PUBLIC", communityId: SERVEUR2 }, [orion]);
  for (const [i, [sessionId, g, par, pour]] of [["r-vote-publique", 0, melodie, [slime, kenan]], ["r-vote-publique", 1, slime, [melodie]], ["r-vote-privee", 3, melodie, [slime]], ["r-a-finir", 1, zephyr, [zephyr, melodie, perle]], ["r-voisine", 2, "r-voisin", []]].entries()) {
    propositions.push({ id: `r-prop-${i}`, sessionId, gameId: jeu(g).id, proposedById: par, createdAt: ilYA(0, 1) });
    for (const userId of pour) { votes.push({ proposalId: `r-prop-${i}`, userId }); gain(userId, "VOTE", `r-prop-${i}`, 5, ilYA(0, 1)); }
  }
  await creer("session", soirees);
  await creer("sessionInvite", invitations);
  await creer("sessionAttendance", presences);
  await creer("sessionResult", resultats);
  await creer("proposal", propositions);
  await creer("vote", votes);
  await creer("sessionApplication", { sessionId: "r-candidature", applicantId: lupin, message: "J'ai le niveau, promis.", createdAt: ilYA(0, 5) });
  await creer("sessionRating", presences.slice(0, 30).map((p, i) => ({ sessionId: p.sessionId, communityId: C, userId: p.userId, rating: 3 + (i % 3) })));
  await creer("groupSessionStats", [{ communityId: C, totalSessionsPlayed: 22 }, { communityId: SERVEUR2, totalSessionsPlayed: 0 }]);
  await creer("groupGameStat", JEUX.map(([cle], g) => ({ communityId: C, gameId: `r-jeu-${cle}`, playCount: Math.ceil((22 - g) / JEUX.length), totalPlayMinutes: 540 })));

  // ── Tournois ───────────────────────────────────────────────────────────────────────────────────────────────────
  const tournoi = (id, name, status, joueurs, plus = {}) => ({ base: { id, name, status, createdById: zephyr, gameId: jeu(4).id, maxPlayers: 8, communityId: C, createdAt: ilYA(8), ...plus }, joueurs });
  const quatre = [zephyr, melodie, slime, kenan];
  const T = [
    tournoi("r-tournoi-finale", "Coupe des cavernes", "IN_PROGRESS", quatre, { maxPlayers: 4 }),
    tournoi("r-tournoi-fini", "Coupe d'automne", "DONE", quatre, { maxPlayers: 4, championId: melodie, createdAt: ilYA(50) }),
    tournoi("r-tournoi-inscriptions", "Grand tournoi du mois", "REGISTRATION", [melodie, slime, nox]),
    tournoi("r-tournoi-familles", "Choc des familles", "REGISTRATION", [], { format: "TEAMS", maxPlayers: 24 }),
  ];
  await creer("tournament", T.map((t) => t.base));
  await creer("tournamentParticipant", T.flatMap((t) => t.joueurs.map((userId, i) => ({ tournamentId: t.base.id, userId, seed: t.base.status === "REGISTRATION" ? 0 : i + 1, eliminatedAt: t.base.status !== "REGISTRATION" && i > 1 ? ilYA(6) : null }))));
  const matchs = (tournamentId, vainqueurFinale) => [
    { id: `${tournamentId}-d1`, tournamentId, round: 1, position: 0, player1Id: zephyr, player2Id: kenan, winnerId: zephyr, completedAt: ilYA(6) },
    { id: `${tournamentId}-d2`, tournamentId, round: 1, position: 1, player1Id: melodie, player2Id: slime, winnerId: melodie, completedAt: ilYA(6) },
    { id: `${tournamentId}-f`, tournamentId, round: 2, position: 0, player1Id: zephyr, player2Id: melodie, winnerId: vainqueurFinale, completedAt: vainqueurFinale ? ilYA(48) : null },
  ];
  await creer("tournamentMatch", [...matchs("r-tournoi-finale", null), ...matchs("r-tournoi-fini", melodie)]);
  [[melodie, 200], [zephyr, 100], [slime, 50], [kenan, 50]].forEach(([u, xp]) => gain(u, "TOURNAMENT_RESULT", "r-tournoi-fini", xp, ilYA(48)));
  await creer("tournamentTeamSettings", { tournamentId: "r-tournoi-familles", communityId: C, maxTeams: 4, registrationClosesAt: ilYA(-7) });
  await creer("tournamentTeamEntry", [{ communityId: C, tournamentId: "r-tournoi-familles", teamId: "r-loups", status: "REGISTERED", decidedAt: ilYA(1) }, { communityId: C, tournamentId: "r-tournoi-familles", teamId: "r-hiboux", status: "INVITED" }]);

  // ── La Tour ────────────────────────────────────────────────────────────────────────────────────────────────────
  const defis = [["SOLO", "Mineur sans lampe", 1, 0], ["SOLO", "Ferme en une saison", 2, 5], ["SOLO", "Viking pacifique", 3, 1], ["TEAM", "Quatre nains, zéro mort", 2, 0], ["TEAM", "But collectif", 1, 4]];
  await creer("towerChallengeDefinition", defis.map(([mode, title, rewardFloors, g], i) => ({ id: `r-defi-${i}`, communityId: C, mode, title, instructions: `Dans ${jeu(g).name}, réussis « ${title} » et montre l'écran de fin.`, rewardFloors, gameId: jeu(g).id, active: true })));
  const essai = (id, userId, n, status, attribue, plus = {}) => ({ id, communityId: C, userId, definitionId: `r-defi-${n}`, requestKey: `recette-${id}-0000`, title: defis[n][1], instructions: `Dans ${jeu(defis[n][3]).name}, réussis « ${defis[n][1]} ».`, rewardFloors: defis[n][2], assignedAt: attribue, expiresAt: new Date(+attribue + 48 * HEURE), status, publicationConsent: true, ...plus });
  const preuve = (quand, n) => ({ submittedAt: quand, proofText: "Capture de l'écran de fin, partie d'hier soir.", proofChannelId: "900000000000000050", proofMessageId: `9000000000000001${String(n).padStart(2, "0")}` });
  const reussis = [[zephyr, 2, 9], [zephyr, 0, 5], [melodie, 1, 8], [slime, 0, 7], [kenan, 2, 6], [nox, 0, 4], [orion, 1, 3]];
  await creer("towerChallengeAttempt", [
    ...reussis.map(([u, n, j], i) => essai(`r-essai-ok-${i}`, u, n, "APPROVED", ilYA(j), { ...preuve(ilYA(j, -4), i), rewardedAt: ilYA(j, -20) })),
    essai("r-essai-vote", yuichiro, 0, "SUBMITTED", ilYA(0, 14), preuve(ilYA(0, 3), 50)),
    essai("r-essai-refuse", perle, 1, "REJECTED", ilYA(4), { ...preuve(ilYA(4, -3), 51), rejectedAt: ilYA(3) }),
    essai("r-essai-cours", fantine, 0, "ASSIGNED", ilYA(0, 6)),
  ]);
  await creer("towerChallengeVote", [{ communityId: C, attemptId: "r-essai-vote", userId: nox, approve: true, createdAt: ilYA(0, 2) }]);
  const etages = new Map();
  for (const [u, n] of reussis) etages.set(u, (etages.get(u) ?? 0) + defis[n][2]);
  await creer("towerChallengeProgress", [...etages].map(([userId, n]) => ({ communityId: C, userId, floorsClimbed: BigInt(n), lastSoloClaimAt: ilYA(3) })));
  await creer("towerChallengeProposal", { id: "r-proposition-defi", communityId: C, proposerId: kenan, title: "Pêche au gros", instructions: "Attrape un poisson légendaire dans Stardew Valley.", rewardFloors: 1 });

  // ── Missions, pass, guerre ─────────────────────────────────────────────────────────────────────────────────────
  const missions = [];
  const TYPES = { DAILY: ["BOOSTER_OPENED", "CARD_RECYCLED", "WISHLIST_VOTED"], WEEKLY: ["SESSION_VALIDATED", "BOOSTER_OPENED", "WISHLIST_PROPOSED"] };
  const CIBLES = { DAILY: [1, 2, 2], WEEKLY: [1, 2, 1] };
  const mission = (userId, scope, quand, slot, finie) => missions.push({ communityId: C, userId, scope, periodKey: scope === "DAILY" ? jourParis(quand) : cleSemaine(jourParis(quand)), slot, missionType: TYPES[scope][slot], target: CIBLES[scope][slot], progress: finie ? CIBLES[scope][slot] : 0, status: finie ? "COMPLETED" : "ACTIVE", completedAt: finie ? quand : null, createdAt: quand });
  H.slice(0, 9).forEach((u, i) => {
    for (let j = 1; j <= 12 - i; j++) for (let slot = 0; slot < 3; slot++) mission(u, "DAILY", ilYA(j), slot, (i + j + slot) % 4 !== 0);
    for (let slot = 0; slot < 3; slot++) mission(u, "WEEKLY", ilYA(7), slot, slot <= i % 3);
  });
  for (let slot = 0; slot < 3; slot++) {
    mission(zephyr, "DAILY", maintenant, slot, slot !== 0); // il ne lui manque qu'un booster à ouvrir
    mission(kenan, "DAILY", maintenant, slot, true); // coffre du jour prêt
  }
  await creer("missionAssignment", missions);
  await creer("factionWar", { communityId: C, startAt: debutMois, endAt: minuitParis(jourParis(new Date(+debutMois + 32 * JOUR)).slice(0, 7) + "-01"), countsFrom: debutMois });

  // ── Cartes ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const RARETES = ["COMMON", "COMMON", "COMMON", "COMMON", "RARE", "RARE", "RARE", "EPIC", "EPIC", "LEGENDARY", "MYTHIC", "SUMMIT"];
  const cartes = [["minecraft", "Minecraft", "Creeper"], ["valheim", "Valheim", "Viking"]].flatMap(([setCode, game, nom], j) => RARETES.map((rarity, i) => {
    const image = `/cartes/minecraft/mc-0${String(i + 1).padStart(2, "0")}.webp`;
    return { id: `r-carte-${String(j * 12 + i).padStart(2, "0")}`, code: `recette-${setCode}-${i + 1}`, name: `${nom} n° ${i + 1}`, rarity, setCode, metadata: { game, number: i + 1, ...(j === 0 && existsSync(`${CODE}/public${image}`) && { image }) } };
  }));
  await creer("card", cartes);
  const STOCK = {
    [zephyr]: { 0: 3, 1: 3, 2: 1, 4: 3, 7: 2, 9: 1 }, [melodie]: { 12: 3, 13: 3, 14: 1, 16: 3, 19: 2 }, [slime]: { 0: 1, 3: 3, 5: 2, 8: 2, 15: 2 }, [kenan]: { 2: 2, 12: 2, 17: 2, 20: 1 },
    [nox]: { 1: 2, 6: 1, 13: 2, 21: 1 }, [perle]: { 0: 2, 5: 2, 14: 2, 18: 1 }, [orion]: { 3: 2, 4: 1, 15: 2, 22: 1 }, [cobalt]: { 0: 2, 12: 2, 16: 1 }, [yuichiro]: { 1: 1, 13: 1, 23: 1 }, [fantine]: { 2: 1 }, [lupin]: { 3: 4, 13: 4, 5: 3 },
  };
  await creer("cardInventory", Object.entries(STOCK).flatMap(([userId, s]) => Object.entries(s).map(([i, quantity]) => ({ communityId: C, userId, cardId: cartes[i].id, quantity }))));
  await creer("cardTrade", { id: "r-offre", communityId: C, initiatorId: slime, partnerId: zephyr, offeredCardId: cartes[3].id, requestedCardId: cartes[1].id, rarity: "COMMON", createdAt: ilYA(1), expiresAt: ilYA(-6) });
  const boosters = { [zephyr]: 3, [melodie]: 1, [slime]: 1, [kenan]: 1, [lupin]: 2 };
  await creer("boosterBalance", Object.entries(boosters).map(([userId, count]) => ({ communityId: C, userId, count })));
  await creer("boosterLedger", Object.entries(boosters).flatMap(([userId, n]) => Array.from({ length: n }, (_, i) => ({ communityId: C, userId, source: "ADMIN", sourceId: `recette-${i}`, dayKey: jourParis(ilYA(2)), createdAt: ilYA(2) }))));
  await creer("fragmentBalance", [{ communityId: C, userId: zephyr, rarity: "COMMON", amount: 60 }, { communityId: C, userId: zephyr, rarity: "RARE", amount: 40 }]);

  // ── XP : registre puis soldes, toujours égaux ──────────────────────────────────────────────────────────────────
  gain(zephyr, "ADMIN_ADJUSTMENT", "recette-bonus", 6000, ilYA(30));
  gain(melodie, "ADMIN_ADJUSTMENT", "recette-bonus", 1500, ilYA(30));
  gain(slime, "ADMIN_ADJUSTMENT", "recette-bonus", 900, ilYA(30));
  gain(cobalt, "ADMIN_ADJUSTMENT", "recette-bonus", 150, ilYA(2)); // exactement le prix d'un booster
  gain(zephyr, "SHOP_BALANCE_PURCHASE", "color-mint", -200, ilYA(15));
  await creer("xpEvent", registre);
  const debutSaison = heureMur(debutMois);
  await creer("season", [
    { id: "r-saison-1", number: 1, communityId: C, name: "Saison 1", startDate: mur(-90, 0), endDate: new Date(+debutSaison - 1), isActive: false },
    { id: "r-saison-2", number: 2, communityId: C, name: "Saison 2", startDate: debutSaison, endDate: new Date(Date.UTC(debutSaison.getUTCFullYear(), debutSaison.getUTCMonth() + 1, 1) - 1), isActive: true },
  ]);
  const somme = (userId, garder) => registre.filter((e) => e.userId === userId && garder(e)).reduce((s, e) => s + e.amount, 0);
  const horsAchat = (e) => e.reason !== "SHOP_BALANCE_PURCHASE";
  await creer("communityMemberStats", [...new Set(registre.map((e) => e.userId))].map((userId) => ({
    communityId: C, userId, xpTotal: somme(userId, (e) => horsAchat(e) && e.createdAt >= debutMois), xpLifetime: somme(userId, horsAchat), xpBalance: somme(userId, () => true),
    tournamentsParticipatedCount: quatre.includes(userId) ? 1 : 0, ...(userId === zephyr && { equippedColorId: "color-mint", streakCount: 3, bestStreakCount: 6, streakLastActiveAt: ilYA(1) }),
  })));
  await creer("communityMemberCosmetic", { communityId: C, userId: zephyr, itemId: "color-mint", purchasedAt: ilYA(15) });
  await creer("seasonSnapshot", quatre.map((userId, i) => ({ seasonId: "r-saison-1", userId, xp: 900 - i * 150, level: 5 - i, rank: i ? "Bronze" : "Argent", position: i + 1 })));

  // ── Mini-jeux, statuts, idées, notifications ───────────────────────────────────────────────────────────────────
  await creer("gameQuizAnswer", [zephyr, melodie, nox].flatMap((userId, i) => [0, 1, 2, 3, 4].map((position) => ({ communityId: C, userId, dayKey: jourParis(ilYA(1)), position, questionId: `recette-${position}`, choice: position % 4, correct: position > i, createdAt: ilYA(1) }))));
  const main = (u) => Object.keys(STOCK[u]).slice(0, 3).map((i) => cartes[i]);
  const duel = (id, a, b, plus) => ({ id, communityId: C, challengerId: a, opponentId: b, challengerHand: main(a).map((c) => c.id), opponentHand: main(b).map((c) => c.id), challengerRarities: main(a).map((c) => c.rarity), opponentRarities: main(b).map((c) => c.rarity), challengerOrder: [], opponentOrder: [], createdAt: ilYA(0, 4), ...plus });
  await creer("gameDuel", [
    duel("r-duel-ouvert", perle, orion, { openKey: `${C}:${paire(perle, orion)}` }),
    duel("r-duel-fini", zephyr, slime, { status: "DONE", challengerOrder: [0, 1, 2], opponentOrder: [2, 1, 0], createdAt: ilYA(2), finishedAt: ilYA(1) }),
  ]);
  await creer("profileStatus", [{ communityId: C, userId: melodie, text: "Partante pour un forage ce soir", expiresAt: ilYA(-1) }, { communityId: C, userId: kenan, text: "En vacances, retour lundi", expiresAt: ilYA(-3) }, { communityId: C, userId: nox, text: "Statut déjà expiré", expiresAt: ilYA(1) }]);
  await creer("idea", [
    { id: "r-idee-0", communityId: C, authorId: melodie, title: "Un mode tournoi rapide", body: "Trois manches, dix minutes, pour finir la soirée en beauté.", createdAt: ilYA(6) },
    { id: "r-idee-1", communityId: C, authorId: nox, title: "Soirées des amis en premier", body: "Voir d'abord les soirées où mes potes sont invités.", status: "ACCEPTED", createdAt: ilYA(20) },
    { id: "r-idee-2", communityId: C, authorId: lupin, title: "Une musique d'attente", body: "Pendant le vote, une petite musique.", status: "REFUSED", refusalReason: "Trop bruyant pour les soirées en vocal.", createdAt: ilYA(25) },
  ]);
  await creer("ideaSupport", [{ communityId: C, ideaId: "r-idee-0", userId: nox }, { communityId: C, ideaId: "r-idee-1", userId: melodie }, { communityId: C, ideaId: "r-idee-1", userId: kenan }]);
  await creer("notification", [
    { userId: zephyr, communityId: C, type: "SESSION_CREATED", title: "Nouvelle soirée", message: "Mélodie t'invite à une soirée.", relatedSessionId: "r-vote-privee", createdAt: ilYA(0, 3) },
    { userId: zephyr, communityId: C, type: "REMINDER", title: "C'est demain", message: "Forage de demain, 21 h.", relatedSessionId: "r-prevue-demain", createdAt: ilYA(0, 1) },
    { userId: zephyr, communityId: C, type: "SESSION_RESULT", title: "Résultats", message: "Ta dernière soirée est validée.", read: true, createdAt: ilYA(1) },
  ]);
  await creer("chatMessage", [{ userId: melodie, sessionId: "r-prevue-demain", communityId: C, content: "Je prends le perceur !", createdAt: ilYA(0, 5) }]);

  const lignes = Object.values(compte).reduce((a, b) => a + b, 0);
  console.log(`[semer] OK : ${lignes} lignes dans ${Object.keys(compte).length} tables ; ${JOUEURS.length} joueurs, ${familles.length} familles, ${soirees.length} soirées, ${cartes.length} cartes ; instant ${maintenant.toISOString()}.`);
  for (const absent of ignore) console.log(`[semer] Ignoré, inconnu de ce checkout : ${absent}`);
}

try { await semer(); } catch (erreur) { console.error("[semer] Échec :", erreur.message.trim().split("\n").slice(-3).join(" ")); process.exitCode = 1; } finally { await db.$disconnect(); }
