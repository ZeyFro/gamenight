import { attendre, dansParis, db, egal, id, jusqua, messages, texte, verifier } from "../commun.mjs";

export default [
  { nom: "soirée de la création au résultat", async jouer(a) {
    let soiree;
    await a.etape("créer une soirée et inviter deux potes", async () => {
      const p = await a.aller("zephyr", "/sessions"), { jour, heure } = dansParis(40 * 3600e3);
      const f = p.locator("form:has(input[name=notifyUserId])").first();
      await f.locator("input[name=date]").first().fill(jour);
      await f.locator("input[name=time]").first().fill(heure);
      for (const nom of ["Mélodie", "Slime"]) await f.locator("label").filter({ hasText: nom }).locator("input[name=notifyUserId]").first().check({ force: true });
      const avant = new Set((await db.session.findMany({ select: { id: true } })).map((s) => s.id));
      await f.getByRole("button", { name: "Créer la soirée" }).click();
      soiree = await jusqua(async () => (await db.session.findMany({ include: { invites: true } })).find((s) => !avant.has(s.id)), "soirée créée");
      egal(soiree.invites.map((i) => i.userId).sort(), [id("melodie"), id("slime")].sort(), "invités");
      egal(soiree.date.toISOString().slice(0, 16), `${jour}T${heure}`, "date enregistrée");
      egal((await db.session.count()) - avant.size, 1, "nombre de soirées créées");
    });
    await a.etape("proposer un jeu", async () => {
      const p = await a.aller("zephyr", `/sessions/${soiree.id}`);
      const champ = p.locator("#propose-game-input");
      await champ.fill("Valheim");
      await p.getByRole("option", { name: /Valheim/ }).or(p.getByRole("button", { name: /^Valheim/ })).first().click();
      await p.getByRole("button", { name: "Proposer", exact: true }).click();
      await jusqua(() => db.proposal.findFirst({ where: { sessionId: soiree.id, gameId: "r-jeu-valheim" } }), "proposition enregistrée");
    });
    await a.etape("un invité vote, une seule fois comptée", async () => {
      const p = await a.aller("melodie", `/sessions/${soiree.id}`);
      await p.getByRole("button", { name: /^Voter/ }).first().click();
      await jusqua(async () => (await db.vote.count({ where: { userId: id("melodie"), proposal: { sessionId: soiree.id } } })) === 1, "vote enregistré");
      egal(await db.xpEvent.count({ where: { userId: id("melodie"), reason: "VOTE", sourceId: (await db.proposal.findFirst({ where: { sessionId: soiree.id } })).id } }), 1, "gain d'XP du vote");
    });
    await a.etape("un non-invité ne voit pas la soirée privée", async () => {
      a.tolerer(/404/);
      const p = await a.aller("cobalt", `/sessions/${soiree.id}`, { statut: null });
      verifier(!/Clôturer|Voter/.test(await texte(p, "body")), "soirée privée visible");
    });
    await a.etape("clôturer le vote", async () => {
      const p = await a.aller("zephyr", `/sessions/${soiree.id}`);
      await p.getByRole("button", { name: "Clôturer le vote maintenant" }).click();
      const confirme = p.getByRole("dialog").getByRole("button", { name: /Clôturer|Confirmer/ });
      if (await confirme.count()) await confirme.last().click();
      const s = await jusqua(async () => { const x = await db.session.findUnique({ where: { id: soiree.id } }); return x.status === "SCHEDULED" && x; }, "soirée programmée");
      egal(s.decidedGameId, "r-jeu-valheim", "jeu retenu");
    });
    await a.etape("terminer une soirée d'hier et saisir les résultats", async () => {
      const p = await a.aller("zephyr", "/sessions/r-a-finir");
      await p.getByRole("button", { name: "Marquer comme terminée" }).click();
      const confirme = p.getByRole("dialog").getByRole("button", { name: /Terminer|Confirmer|Marquer/ });
      if (await confirme.count()) await confirme.last().click();
      await jusqua(async () => (await db.session.findUnique({ where: { id: "r-a-finir" } })).status === "DONE", "soirée terminée");
      const q = await a.aller("zephyr", "/sessions/r-a-finir/resultats");
      await q.getByRole("button", { name: /^Confirmer la participation/ }).click();
      await jusqua(async () => (await db.sessionAttendance.count({ where: { sessionId: "r-a-finir", present: true } })) >= 2, "présences enregistrées");
      return `${await db.xpEvent.count({ where: { sourceId: "r-a-finir" } })} gains d'XP`;
    });
    await a.etape("l'historique la montre", async () => {
      const p = await a.aller("melodie", "/sessions?tab=history");
      verifier(await p.locator('main a[href="/sessions/r-a-finir"]').count(), "soirée absente de l'historique");
    });
  } },

  { nom: "soirée publique, candidature, annulation", besoins: {
    "rejoindre une soirée publique depuis la liste": ["SESSION_VISIBILITY_ENABLED"],
    "candidater puis être accepté": ["SESSION_VISIBILITY_ENABLED"],
  }, async jouer(a) {
    await a.etape("rejoindre une soirée publique depuis la liste", async () => {
      const p = await a.aller("nox", "/sessions");
      await p.getByRole("button", { name: "Rejoindre" }).first().click();
      await jusqua(() => db.sessionInvite.findFirst({ where: { userId: id("nox"), status: "ACTIVE", session: { visibility: "PUBLIC", status: { in: ["SCHEDULED", "VOTING"] } } } }), "inscription");
    });
    await a.etape("candidater puis être accepté", async () => {
      const p = await a.aller("slime", "/sessions");
      await p.locator("textarea[name=message]").first().fill("Je viens avec du café.");
      await p.getByRole("button", { name: "Candidater" }).first().click();
      await jusqua(() => db.sessionApplication.findFirst({ where: { applicantId: id("slime"), status: "PENDING" } }), "candidature en attente");
      const q = await a.aller("kenan", "/sessions/r-candidature/invites");
      await q.locator("li,div,article").filter({ hasText: "Slime" }).filter({ has: q.getByRole("button", { name: "Accepter" }) }).last().getByRole("button", { name: "Accepter" }).click();
      await jusqua(() => db.sessionInvite.findFirst({ where: { sessionId: "r-candidature", userId: id("slime"), status: "ACTIVE" } }), "invitation après acceptation");
    });
    await a.etape("annuler une soirée", async () => {
      const p = await a.aller("zephyr", "/sessions/r-prevue-demain");
      await p.getByRole("button", { name: /^Annuler/ }).first().click();
      await attendre(400);
      const confirme = p.getByRole("dialog").getByRole("button", { name: /Annuler la soirée|Confirmer|Oui/ });
      if (await confirme.count()) await confirme.last().click();
      await jusqua(async () => (await db.session.findUnique({ where: { id: "r-prevue-demain" } })).status === "CANCELLED", "soirée annulée");
    });
    await a.etape("la soirée d'un autre serveur reste invisible", async () => {
      a.tolerer(/404/);
      const p = await a.aller("zephyr", "/sessions/r-voisine", { statut: null });
      verifier(!/Secret du serveur voisin/.test(await texte(p, "body")), "soirée du serveur voisin visible");
    });
  } },

  { nom: "jouer maintenant", async jouer(a) {
    let partie;
    await a.etape("démarrer une partie", async () => {
      const p = await a.aller("zephyr", "/jouer-maintenant");
      await p.locator("#tournament-game-input").fill("Deep Rock");
      await p.getByRole("option", { name: /Deep Rock/ }).or(p.getByRole("button", { name: /^Deep Rock/ })).first().click();
      await p.getByRole("button", { name: /^Démarrer/ }).click();
      partie = await jusqua(() => db.instantSession.findFirst({ where: { createdById: id("zephyr"), status: "ACTIVE" } }), "partie active");
    });
    await a.etape("un pote la rejoint", async () => {
      const p = await a.aller("melodie", `/jouer-maintenant/${partie.id}`);
      await p.getByRole("button", { name: /Rejoindre/ }).first().click();
      await jusqua(() => db.instantSessionPresenceInterval.findFirst({ where: { instantSessionId: partie.id, userId: id("melodie") } }), "présence enregistrée");
    });
    await a.etape("la terminer", async () => {
      const p = await a.aller("zephyr", `/jouer-maintenant/${partie.id}`);
      await p.getByRole("button", { name: /Terminer|Arrêter|Fin/ }).first().click();
      const confirme = p.getByRole("dialog").or(p.getByRole("alertdialog")).getByRole("button", { name: /terminer|Confirmer/i });
      await confirme.last().click();
      await jusqua(async () => (await db.instantSession.findUnique({ where: { id: partie.id } })).status === "ENDED", "partie terminée");
    });
  } },
];
