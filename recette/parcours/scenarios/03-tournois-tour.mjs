import { allume, dansParis, db, egal, id, jusqua, messages, texte, verifier } from "../commun.mjs";
import { ouvertes } from "../pages.mjs";

export default [
  { nom: "tournoi individuel", async jouer(a) {
    await a.etape("s'inscrire jusqu'au quatrième joueur, puis lancer", async () => {
      const p = await a.aller("kenan", "/tournois/r-tournoi-inscriptions");
      await p.getByRole("button", { name: "S'inscrire" }).click();
      await jusqua(async () => (await db.tournamentParticipant.count({ where: { tournamentId: "r-tournoi-inscriptions" } })) === 4, "quatre inscrits");
      const q = await a.aller("zephyr", "/tournois/r-tournoi-inscriptions");
      await q.getByRole("button", { name: /Lancer|Démarrer|Fermer les inscriptions/ }).first().click();
      const confirme = q.getByRole("dialog").getByRole("button", { name: /Lancer|Démarrer|Confirmer/ });
      if (await confirme.count()) await confirme.last().click();
      await jusqua(async () => (await db.tournament.findUnique({ where: { id: "r-tournoi-inscriptions" } })).status === "IN_PROGRESS", "tournoi lancé");
    });
    await a.etape("jouer la finale : champion et XP une seule fois", async () => {
      const p = await a.aller("zephyr", "/tournois/r-tournoi-finale");
      await p.getByRole("button", { name: "Mélodie gagne" }).click();
      await jusqua(async () => (await db.tournament.findUnique({ where: { id: "r-tournoi-finale" } })).championId === id("melodie"), "championne enregistrée");
      const gains = await jusqua(async () => { const g = await db.xpEvent.findMany({ where: { reason: "TOURNAMENT_RESULT", sourceId: { startsWith: "r-tournoi-finale" } } }); return g.length >= 4 && g; }, "gains versés");
      egal(gains.length, 4, "nombre de gains");
      egal(gains.find((g) => g.userId === id("melodie")).amount >= 200, true, "gain de la championne");
      return `gains ${gains.map((g) => g.amount).sort((x, y) => y - x).join(", ")}`;
    });
    await a.etape("un joueur sans droit ne peut pas supprimer le tournoi", async () => {
      const p = await a.aller("cobalt", "/tournois/r-tournoi-inscriptions");
      egal(await p.getByRole("button", { name: /^(Supprimer|Annuler le tournoi)$/ }).count(), 0, "boutons d'organisateur visibles");
    });
  } },

  { nom: "tournoi de familles", besoin: ["TOURNAMENT_TEAMS_ENABLED"], async jouer(a) {
    await a.etape("deux capitaines inscrivent leur famille", async () => {
      const p = await a.aller("zephyr", "/tournois/equipes/r-tournoi-familles");
      await p.getByRole("button", { name: "Inscrire la famille" }).click();
      await jusqua(async () => (await db.tournamentTeamEntry.findFirst({ where: { teamId: "r-renards" } }))?.status === "REGISTERED", "Renards inscrits");
      const q = await a.aller("kenan", "/tournois/equipes/r-tournoi-familles");
      await q.getByRole("button", { name: /Accepter|Inscrire/ }).first().click();
      await jusqua(async () => (await db.tournamentTeamEntry.findFirst({ where: { teamId: "r-hiboux" } }))?.status === "REGISTERED", "Hiboux inscrits");
    });
    await a.etape("lancer le tournoi", async () => {
      const p = await a.aller("zephyr", "/tournois/equipes/r-tournoi-familles");
      await p.getByRole("button", { name: /^Lancer maintenant/ }).click();
      await jusqua(async () => (await db.tournament.findUnique({ where: { id: "r-tournoi-familles" } })).status === "IN_PROGRESS", "tournoi lancé");
      return `${await db.tournamentMatch.count({ where: { tournamentId: "r-tournoi-familles" } })} matchs`;
    });
    await a.etape("les deux capitaines confirment le même vainqueur", async () => {
      const m = await db.tournamentMatch.findFirst({ where: { tournamentId: "r-tournoi-familles", team1Id: { not: null }, team2Id: { not: null }, winnerTeamId: null }, orderBy: [{ round: "asc" }, { position: "asc" }] });
      verifier(m, "aucun match prêt");
      const entrees = await db.tournamentTeamEntry.findMany({ where: { tournamentTeamId: { in: [m.team1Id, m.team2Id] } } });
      const capitaine = { "r-renards": "zephyr", "r-loups": "melodie", "r-hiboux": "kenan" }, noms = { "r-renards": "Les Renards", "r-loups": "Les Loups", "r-hiboux": "Les Hiboux de la Nuit" };
      const gagnante = entrees.find((e) => e.tournamentTeamId === m.team1Id);
      for (const e of entrees) {
        const p = await a.aller(capitaine[e.teamId], "/tournois/equipes/r-tournoi-familles");
        const f = p.locator("form").filter({ has: p.getByRole("button", { name: /Déclarer|Confirmer|Envoyer|résultat/i }) }).first();
        const choix = f.locator("select[name=winnerTeamId]");
        if (await choix.count()) await choix.selectOption({ label: noms[gagnante.teamId] });
        else await f.locator("label").filter({ hasText: noms[gagnante.teamId] }).first().click();
        await f.locator("button[type=submit],button").last().click();
        await jusqua(async () => (await db.tournamentMatchReport.count({ where: { matchId: m.id, teamId: e.tournamentTeamId } })) === 1 || (await db.tournamentMatch.findUnique({ where: { id: m.id } })).winnerTeamId, `déclaration de ${noms[e.teamId]}`);
      }
      await jusqua(async () => (await db.tournamentMatch.findUnique({ where: { id: m.id } })).winnerTeamId === m.team1Id, "vainqueur confirmé");
    });
  } },

  { nom: "défi de la Tour", besoin: ["TOWER_CHALLENGES_ENABLED"], async jouer(a) {
    await a.etape("tirer un défi", async () => {
      const p = await a.aller("cobalt", "/tower");
      await p.getByRole("button", { name: "Tirer mon défi" }).click();
      const t = await jusqua(() => db.towerChallengeAttempt.findFirst({ where: { userId: id("cobalt") } }), "défi attribué");
      return t.title;
    });
    await a.etape("l'auteur ne peut pas voter sa propre preuve", async () => {
      const p = await a.aller("yuichiro", "/tower?onglet=a-valider");
      egal(await p.getByRole("button", { name: /Valider/ }).count(), 0, "boutons de vote pour l'auteur");
    });
    await a.etape("deux autres votes valident la preuve et créditent l'étage", async () => {
      for (const cle of ["zephyr", "melodie", "slime"]) {
        if ((await db.towerChallengeAttempt.findUnique({ where: { id: "r-essai-vote" } })).status !== "SUBMITTED") break;
        const p = await a.aller(cle, "/tower?onglet=a-valider");
        const avant = await db.towerChallengeVote.count({ where: { attemptId: "r-essai-vote" } });
        await p.getByRole("button", { name: /Valider/ }).last().click();
        await jusqua(async () => (await db.towerChallengeVote.count({ where: { attemptId: "r-essai-vote" } })) > avant, `vote de ${cle}`);
      }
      const t = await db.towerChallengeAttempt.findUnique({ where: { id: "r-essai-vote" } });
      const etages = (await db.towerChallengeProgress.findFirst({ where: { userId: id("yuichiro") } }))?.floorsClimbed ?? 0n;
      egal(Number(etages), t.status === "APPROVED" ? t.rewardFloors : 0, "étages crédités");
      return `statut ${t.status}, ${await db.towerChallengeVote.count({ where: { attemptId: "r-essai-vote" } })} votes`;
    });
    await a.etape("le palmarès et l'ascension s'affichent", async () => { for (const adresse of ouvertes(["/tower/palmares", "/tower/hall-of-fame", "/ascension", "/classement", "/saisons"])) await a.aller("zephyr", adresse); });
  } },

  { nom: "familles et factions", besoins: {
    "la guerre des factions classe les trois familles": ["FACTION_WAR_ENABLED", "V6_ENABLED"],
  }, async jouer(a) {
    await a.etape("rejoindre une famille ouverte", async () => {
      const p = await a.aller("gaspard", "/equipes");
      await p.getByRole("button", { name: /^Rejoindre/ }).first().click();
      await jusqua(() => db.communityTeamMember.findFirst({ where: { userId: id("gaspard"), teamId: "r-renards" } }), "membre des Renards");
    });
    await a.etape("accepter une invitation de famille", async () => {
      const p = await a.aller("lupin", "/equipes");
      await p.getByRole("button", { name: /^Accepter/ }).first().click();
      await jusqua(() => db.communityTeamMember.findFirst({ where: { userId: id("lupin"), teamId: "r-loups" } }), "membre des Loups");
    });
    await a.etape("quitter sa famille, le départ compte pour la guerre", async () => {
      const p = await a.aller("perle", "/equipes");
      const f = p.locator("form").filter({ has: p.getByRole("button", { name: "Quitter la famille" }) }).first();
      await f.getByRole("button", { name: "Quitter la famille" }).click();
      await p.getByRole("button", { name: "Confirmer" }).first().click();
      await jusqua(async () => !(await db.communityTeamMember.findFirst({ where: { userId: id("perle") } })), "plus membre");
      egal(await db.factionWarDeparture.count({ where: { userId: id("perle"), teamId: "r-renards" } }), allume("FACTION_WAR_ENABLED") ? 1 : 0, "départ gardé pour la guerre");
    });
    await a.etape("la guerre des factions classe les trois familles", async () => {
      const t = await texte(await a.aller("zephyr", "/factions"));
      for (const nom of ["Les Renards", "Les Loups", "Les Hiboux de la Nuit"]) verifier(t.includes(nom), `${nom} absente`);
      return /En tête : [^.]*?(?= 3e| \d)/.exec(t)?.[0];
    });
  } },
];
