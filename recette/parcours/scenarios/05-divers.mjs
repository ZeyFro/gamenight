import { attendre, db, egal, id, jusqua, messages, solde, texte, verifier } from "../commun.mjs";
import { ouvertes } from "../pages.mjs";

export default [
  { nom: "quiz et duel à deux comptes", besoin: ["MINI_GAMES_ENABLED", "TCG_ENABLED", "POTES_FRIENDS_ENABLED"], async jouer(a) {
    await a.etape("répondre aux cinq questions, sans XP ni seconde partie", async () => {
      const p = await a.aller("zephyr", "/mini-jeux/quiz"), avant = await solde("zephyr");
      for (let i = 0; i < 5; i++) {
        await p.locator("section[aria-labelledby=quiz-question] li button").first().click();
        const suite = p.getByRole("button", { name: /Suivante|Voir/ });
        if (await suite.waitFor({ timeout: 5000 }).then(() => true, () => false)) await suite.click();
      }
      await attendre(800);
      egal(await solde("zephyr"), avant, "le quiz ne rapporte aucune XP");
      const reponses = await db.gameQuizAnswer.count({ where: { userId: id("zephyr") } });
      const q = await a.aller("zephyr", "/mini-jeux/quiz");
      egal(await q.locator("section[aria-labelledby=quiz-question] li button").count(), 0, "quiz rejouable le même jour");
      egal(await db.gameQuizAnswer.count({ where: { userId: id("zephyr") } }), reponses, "réponses après relecture");
      return `${reponses} réponses en base`;
    });
    const jouer = async (cle, adresse) => {
      const p = await a.aller(cle, adresse);
      for (const i of [0, 1, 2]) { await p.locator("button[aria-pressed]").nth(i).click(); await attendre(120); }
      await p.getByRole("button", { name: /^Valider mon ordre/ }).click();
      return p;
    };
    let duel;
    await a.etape("lancer un duel contre Mélodie", async () => {
      const p = await a.aller("zephyr", "/mini-jeux/duel"), avant = new Set((await db.gameDuel.findMany({ select: { id: true } })).map((d) => d.id));
      await p.getByLabel("Ton adversaire").selectOption({ label: "Mélodie" });
      await p.getByRole("button", { name: "Lancer le duel" }).click();
      duel = await jusqua(async () => (await db.gameDuel.findMany()).find((d) => !avant.has(d.id)), "duel créé");
    });
    await a.etape("les deux ordres joués donnent un résultat", async () => {
      const total = await db.cardInventory.aggregate({ _sum: { quantity: true } });
      await jouer("zephyr", "/mini-jeux/duel"); await attendre(1200);
      await jouer("melodie", "/mini-jeux/duel");
      const d = await jusqua(async () => { const x = await db.gameDuel.findUnique({ where: { id: duel.id } }); return !["OPEN", "PENDING"].includes(x.status) && x; }, "duel terminé");
      egal(await db.cardInventory.aggregate({ _sum: { quantity: true } }), total, "cartes misées");
      return d.status;
    });
  } },

  { nom: "assistant", besoin: ["ASSISTANT_ENABLED"], async jouer(a) {
    const demander = async (phrase) => {
      const p = await a.aller("zephyr", "/assistant");
      await p.locator("#assistant-text").fill(phrase);
      await p.getByRole("button", { name: "Demander" }).click();
      await p.getByRole("region", { name: "Réponse" }).waitFor();
      await attendre(500);
      return p;
    };
    await a.etape("préparer une soirée et la créer", async () => {
      const avant = new Set((await db.session.findMany({ select: { id: true } })).map((s) => s.id));
      const p = await demander("Soirée Deep Rock Galactic demain à 21h avec Slime");
      // Après minuit, l'assistant demande de quel « demain » il s'agit ; il peut aussi poser d'autres questions.
      const creer = p.getByRole("button", { name: "Créer la soirée" }), choix = p.getByRole("region", { name: "Réponse" }).locator("li button");
      for (let i = 0; i < 4 && !(await creer.count()) && await choix.count(); i++) { await choix.nth(i === 0 && await choix.count() > 2 ? 1 : 0).click(); await attendre(500); }
      await creer.click();
      const s = await jusqua(async () => (await db.session.findMany({ include: { invites: true, proposals: { include: { game: true } } } })).find((x) => !avant.has(x.id)), "soirée créée");
      egal(s.date.toISOString().slice(11, 16), "21:00", "heure comprise");
      verifier(s.invites.some((i) => i.userId === id("slime")), "Slime n'est pas invité");
      return s.proposals.map((x) => x.game.name).join(", ");
    });
    await a.etape("répondre à une question d'aide", async () => {
      const p = await demander("comment échanger une carte ?");
      verifier(/échange/i.test(await texte(p)), "aucune réponse sur les échanges");
    });
    await a.etape("une phrase incompréhensible ne crée rien", async () => {
      const n = await db.session.count();
      await demander("blorp zgueg 42 <script>alert(1)</script>");
      egal(await db.session.count(), n, "soirées");
    });
  } },

  { nom: "idées", besoin: ["IDEA_BOX_ENABLED", "V6_ENABLED"], async jouer(a) {
    let idee;
    await a.etape("proposer une idée", async () => {
      const p = await a.aller("slime", "/idees");
      await p.getByRole("button", { name: "Proposer une idée" }).click();
      const d = p.getByRole("dialog");
      await d.locator("input").first().fill("Des succès de recette");
      await d.locator("textarea").first().fill("Un badge pour chaque parcours réussi.");
      await d.locator("button[type=submit]").click();
      idee = await jusqua(() => db.idea.findFirst({ where: { authorId: id("slime"), title: "Des succès de recette" } }), "idée enregistrée");
    });
    await a.etape("un autre joueur la soutient", async () => {
      const p = await a.aller("perle", "/idees?tri=recentes");
      await p.getByRole("button", { name: /^Soutenir « Des succès de recette »/ }).first().click();
      await jusqua(() => db.ideaSupport.findFirst({ where: { ideaId: idee.id, userId: id("perle") } }), "soutien enregistré");
    });
    await a.etape("l'administrateur l'accepte, l'auteur est prévenu", async () => {
      const p = await a.aller("admin", "/idees?tri=recentes"), avant = await db.notification.count({ where: { userId: id("slime") } });
      await p.getByRole("button", { name: "Gérer « Des succès de recette »" }).first().click();
      const d = p.getByRole("dialog");
      await d.locator("select").selectOption({ label: "Acceptée" });
      await d.getByRole("button", { name: "Enregistrer l’état" }).click();
      await jusqua(async () => (await db.idea.findUnique({ where: { id: idee.id } })).status === "ACCEPTED", "idée acceptée");
      await jusqua(async () => (await db.notification.count({ where: { userId: id("slime") } })) > avant, "notification de l'auteur");
    });
    await a.etape("un joueur ne voit pas les boutons d'administration", async () => egal(await (await a.aller("perle", "/idees")).getByRole("button", { name: /^Gérer/ }).count(), 0, "boutons Gérer"));
  } },

  { nom: "bilan", besoin: ["YEAR_RECAP_ENABLED", "V6_ENABLED"], async jouer(a) {
    await a.etape("parcourir toutes les cartes du bilan", async () => {
      const p = await a.aller("zephyr", "/bilan"), suivante = p.getByRole("button", { name: "Carte suivante" });
      let n = 0;
      while (n < 20 && await suivante.count() && await suivante.isEnabled()) { await suivante.click({ force: true }); await attendre(350); n++; }
      verifier(n > 0, "aucune carte à parcourir");
      return `${n} avances`;
    });
  } },

  { nom: "administrateur", besoins: {
    "accepter une proposition de défi": ["TOWER_CHALLENGES_ENABLED", "TOWER_CHALLENGE_PROPOSALS_ENABLED"],
    "la décision est au journal des opérations": ["TOWER_CHALLENGES_ENABLED", "TOWER_CHALLENGE_PROPOSALS_ENABLED"],
  }, async jouer(a) {
    await a.etape("toutes les pages d'administration s'ouvrent", async () => {
      for (const adresse of ouvertes(["/admin", "/admin?tab=superlatifs", "/admin?tab=badges", "/admin?tab=joueurs", "/admin?tab=jeux-stats", "/admin?tab=reglages", "/admin?tab=confidentialite", "/admin?tab=nettoyage", "/admin?tab=communautes", "/admin/journal", "/admin/echanges", "/admin/erreurs", "/admin/sante", "/admin/tableau-de-bord", "/admin/tower-propositions", "/admin/tower-irregular"])) await a.aller("admin", adresse);
    });
    await a.etape("un membre ordinaire n'y entre pas", async () => {
      a.tolerer(/404/);
      for (const adresse of ["/admin", "/admin/journal", "/admin/echanges", "/admin/sante"]) {
        const t = await texte(await a.aller("melodie", adresse, { statut: null }), "body");
        verifier(!/Journal des opérations|Échanges de cartes signalés|Réservé aux admins/.test(t), `${adresse} visible par Mélodie`);
      }
    });
    await a.etape("accepter une proposition de défi", async () => {
      const p = await a.aller("admin", "/admin/tower-propositions"), n = await db.towerChallengeDefinition.count();
      await p.getByRole("button", { name: "Accepter" }).first().click();
      await jusqua(async () => (await db.towerChallengeDefinition.count()) === n + 1, "défi ajouté");
    });
    await a.etape("la décision est au journal des opérations", async () => { // #1172
      egal(await db.sensitiveOperationLog.count(), 1, "lignes du journal après l'acceptation");
    });
    await a.etape("corriger l'XP d'un joueur, registre et solde d'accord", async () => {
      const p = await a.aller("admin", `/admin?tab=joueurs&q=Perle&u=${id("perle")}`);
      const champ = p.getByLabel(/Nouvelle valeur d.XP/);
      const avant = await solde("perle");
      const depart = (await db.communityMemberStats.findFirst({ where: { userId: id("perle") } })).xpTotal;
      await champ.fill(String(depart + 25));
      const raison = p.locator("main textarea").last();
      await raison.fill("Correction de recette");
      await p.getByRole("button", { name: /^Corriger l.XP/ }).first().click();
      const c = p.getByRole("dialog").or(p.getByRole("alertdialog")).getByRole("button", { name: /Confirmer|Corriger|Appliquer/ });
      await c.last().click();
      await jusqua(async () => (await solde("perle")) !== avant, "solde corrigé");
      const somme = (await db.xpEvent.aggregate({ where: { userId: id("perle") }, _sum: { amount: true } }))._sum.amount;
      egal(await solde("perle"), somme, "solde = somme du registre");
      await jusqua(() => db.sensitiveOperationLog.findFirst({ where: { actorId: id("admin"), action: "player.xp_adjust" } }), "trace au journal");
      return `${avant} → ${await solde("perle")}`;
    });
  } },
];
