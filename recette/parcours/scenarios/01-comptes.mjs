import { attendre, db, egal, id, jusqua, messages, texte, verifier } from "../commun.mjs";

/** Ferme la fenêtre de bienvenue d'un nouveau membre si elle est ouverte. */
async function sansAccueil(page) {
  const plusTard = page.getByRole("button", { name: /^Plus tard/ });
  if (await plusTard.waitFor({ timeout: 2_500 }).then(() => true, () => false)) { await plusTard.click(); await plusTard.waitFor({ state: "hidden" }); }
}

export default [
  { nom: "visiteur", async jouer(a) {
    await a.etape("l'accueil propose la connexion Discord", async () => {
      const p = await a.aller(null, "/");
      verifier(await p.getByRole("button", { name: /Discord/ }).isVisible(), "bouton de connexion absent");
    });
    await a.etape("les pages protégées renvoient à l'accueil", async () => {
      for (const adresse of ["/cartes", "/sessions/r-vote-publique", "/potes/r-zephyr", "/pass", "/profil/compte"]) {
        const p = await a.aller(null, adresse);
        egal(new URL(p.url()).pathname, "/", `arrivée depuis ${adresse}`);
        verifier(!/Zéphyr|Mélodie/.test(await texte(p, "body")), `donnée d'un joueur visible depuis ${adresse}`);
      }
    });
    await a.etape("l'administration n'existe pas pour un visiteur", async () => {
      a.tolerer(/404/);
      const p = await a.aller(null, "/admin", { statut: null });
      verifier(!/Zéphyr|Joueurs|Journal/.test(await texte(p, "body")), "contenu d'administration visible");
    });
    await a.etape("les pages légales restent ouvertes", async () => { for (const adresse of ["/mentions-legales", "/confidentialite", "/conditions"]) await a.aller(null, adresse); });
    await a.etape("un compte sans serveur ne voit rien du groupe", async () => {
      const p = await a.aller("seul", "/sessions", { statut: null });
      verifier(!/Forage de demain|On joue à quoi/.test(await texte(p, "body")), "soirée visible sans serveur");
    });
  } },

  { nom: "nouveau membre", async jouer(a) {
    await a.etape("l'accueil et chaque écran vide s'affichent", async () => {
      for (const adresse of ["/", "/bienvenue", "/cartes", "/cartes/album", "/cartes/atelier", "/cartes/echanges", "/missions", "/pass", "/factions", "/profil", "/profil/badges", "/bilan", "/mini-jeux/duel", "/notifications", "/tower"]) await a.aller("neuf", adresse);
    });
    await a.etape("il reporte la fenêtre de bienvenue", async () => { await sansAccueil(await a.aller("neuf", "/")); });
    await a.etape("il passe l'étape Steam", async () => {
      const p = await a.aller("neuf", "/bienvenue");
      await p.getByRole("button", { name: "Je n’utilise pas Steam" }).click();
      await jusqua(() => db.notificationEvent.findFirst({ where: { eventType: "ONBOARDING_STEAM_CHOICE", sourceId: id("neuf") } }), "choix Steam enregistré");
    });
    await a.etape("il renseigne une disponibilité", async () => {
      const p = await a.aller("neuf", "/disponibilites");
      await p.getByRole("button", { name: /Dispo en soirée/ }).first().click();
      const c = await jusqua(() => db.weeklyAvailability.findFirst({ where: { userId: id("neuf") } }), "créneau enregistré");
      return `jour ${c.dayOfWeek}, ${c.startTime} à ${c.endTime}`;
    });
    await a.etape("il rejoint la soirée publique", async () => {
      const p = await a.aller("neuf", "/sessions");
      await sansAccueil(p);
      await p.getByRole("button", { name: "Rejoindre" }).first().click();
      await jusqua(() => db.sessionInvite.findFirst({ where: { userId: id("neuf"), status: "ACTIVE" } }), "inscription à la soirée");
    });
  } },

  { nom: "potes et carte d'amitié", async jouer(a) {
    await a.etape("accepter une demande", async () => {
      const p = await a.aller("zephyr", "/potes");
      await p.getByRole("button", { name: "Accepter", exact: true }).first().click();
      await jusqua(async () => (await db.friendship.findFirst({ where: { requesterId: id("yuichiro"), addresseeId: id("zephyr") } })).status === "ACCEPTED", "demande de Yuichiro acceptée");
    });
    await a.etape("demander un ami, l'autre accepte", async () => {
      const p = await a.aller("neuf", "/potes");
      await sansAccueil(p);
      await p.locator("li,article,div").filter({ has: p.locator('a[href="/potes/r-cobalt"]') }).filter({ has: p.getByRole("button", { name: "Ajouter", exact: true }) }).last().getByRole("button", { name: "Ajouter", exact: true }).click();
      await jusqua(() => db.friendship.findFirst({ where: { requesterId: id("neuf"), addresseeId: id("cobalt"), status: "PENDING" } }), "demande envoyée à Cobalt");
      const q = await a.aller("cobalt", "/potes");
      await q.getByRole("button", { name: "Accepter", exact: true }).first().click();
      await jusqua(() => db.friendship.findFirst({ where: { requesterId: id("neuf"), addresseeId: id("cobalt"), status: "ACCEPTED" } }), "amitié acceptée");
    });
    await a.etape("la carte d'amitié compte les soirées communes", async () => {
      const p = await a.aller("zephyr", "/potes/r-melodie");
      const communes = await db.$queryRaw`SELECT count(*)::int AS n FROM "SessionAttendance" x JOIN "SessionAttendance" y USING ("sessionId") WHERE x."userId" = ${id("zephyr")} AND y."userId" = ${id("melodie")} AND x.present AND y.present`;
      const t = await texte(p);
      verifier(t.includes("Carte d’amitié"), "carte d'amitié absente");
      verifier(t.includes(`${communes[0].n} soirées ensemble`), `« ${communes[0].n} soirées ensemble » introuvable`);
    });
    await a.etape("profil masqué et profil d'un autre serveur : introuvables", async () => {
      for (const cle of ["r-masque", "r-voisin"]) {
        a.tolerer(/404/);
        const p = await a.aller("zephyr", `/potes/${cle}`, { statut: null });
        verifier(!/Masqué|Voisine/.test(await texte(p, "body")), `fiche ${cle} visible`);
      }
    });
    await a.etape("masquer son profil", async () => {
      const p = await a.aller("nox", "/potes");
      await p.getByRole("button", { name: "Masquer mon profil" }).click();
      await jusqua(async () => (await db.userProfileVisibility.findUnique({ where: { userId: id("nox") } }))?.visibility === "HIDDEN", "profil masqué");
    });
  } },

  { nom: "notifications", async jouer(a) {
    await a.etape("tout marquer comme lu", async () => {
      const p = await a.aller("zephyr", "/notifications");
      await p.getByRole("button", { name: "Tout marquer comme lu" }).click();
      await jusqua(async () => (await db.notification.count({ where: { userId: id("zephyr"), read: false } })) === 0, "plus aucune notification non lue");
    });
    await a.etape("couper une catégorie", async () => {
      const p = await a.aller("zephyr", "/profil/parametres");
      await p.getByRole("button", { name: "Désactiver les notifications personnelles : Tournois" }).click();
      await jusqua(async () => (await db.userNotificationPreference.findFirst({ where: { userId: id("zephyr"), category: "TOURNAMENT" } }))?.enabled === false, "préférence enregistrée");
    });
  } },

  { nom: "réglages et apparence", async jouer(a) {
    await a.etape("changer sa couleur", async () => {
      const p = await a.aller("melodie", "/profil/parametres");
      const avant = (await db.user.findUnique({ where: { id: id("melodie") } })).color;
      await p.getByRole("button", { name: "Choisir Vert" }).click();
      const appliquer = p.getByRole("button", { name: "Appliquer" });
      if (await appliquer.isEnabled()) await appliquer.click().catch(() => {});
      await jusqua(async () => (await db.user.findUnique({ where: { id: id("melodie") } })).color !== avant, "couleur enregistrée");
    });
    await a.etape("passer en clair puis revenir en sombre", async () => {
      const p = await a.aller("melodie", "/apparence");
      const fond = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
      await p.getByRole("button", { name: "Clair", exact: true }).click(); await attendre(500);
      const clair = await fond();
      await p.getByRole("button", { name: "Sombre", exact: true }).click(); await attendre(500);
      verifier(clair !== await fond(), "le fond ne change pas");
    });
    await a.etape("statut du moment visible par un ami", async () => {
      const p = await a.aller("zephyr", "/profil");
      const champ = p.getByLabel(/Ton statut/);
      await champ.fill("Partant pour un forage");
      await p.locator("form").filter({ has: champ }).getByRole("button", { name: "Enregistrer" }).click();
      await jusqua(async () => (await db.profileStatus.findFirst({ where: { userId: id("zephyr") } }))?.text === "Partant pour un forage", "statut enregistré");
      const q = await a.aller("melodie", "/potes/r-zephyr");
      verifier((await texte(q)).includes("Partant pour un forage"), "statut invisible pour l'ami");
    });
    await a.etape("exporter ses données, sans celles des autres", async () => {
      const p = await a.aller("zephyr", "/profil/compte");
      const r = await p.request.get(new URL("/api/compte/export", p.url()).href);
      egal(r.status(), 200, "statut de l'export");
      const corps = await r.text();
      JSON.parse(corps);
      verifier(corps.includes("Zéphyr") && !/discordAccessToken|discordRefreshToken/.test(corps), "export incomplet ou jeton présent");
    });
  } },

  { nom: "suppression de compte", async jouer(a) {
    await a.etape("la suppression efface les données personnelles", async () => {
      const u = id("kenan");
      const p = await a.aller("kenan", "/profil/compte");
      const champ = p.locator("input[name=confirmation]");
      const consigne = await texte(p, "form:has(input[name=confirmation])");
      const mot = /[«"]\s*([^»"]+?)\s*[»"]/.exec(consigne)?.[1] ?? "SUPPRIMER";
      await champ.fill(mot);
      await p.getByRole("button", { name: "Supprimer définitivement mon compte" }).click();
      await jusqua(async () => { const x = await db.user.findUnique({ where: { id: u } }); return !x || x.discordName !== "Kenan"; }, "compte effacé ou anonymisé", 20_000);
      const reste = { cartes: await db.cardInventory.count({ where: { userId: u } }), membre: await db.communityTeamMember.count({ where: { userId: u } }), amis: await db.friendship.count({ where: { OR: [{ requesterId: u }, { addresseeId: u }] } }), statut: await db.profileStatus.count({ where: { userId: u } }), missions: await db.missionAssignment.count({ where: { userId: u } }) };
      egal(reste, { cartes: 0, membre: 0, amis: 0, statut: 0, missions: 0 }, "données restantes");
      egal(await db.communityTeamMember.count({ where: { teamId: "r-hiboux" } }), 2, "membres restants de sa famille");
    });
    await a.etape("la session ne sert plus à rien", async () => {
      const p = await a.aller("kenan", "/cartes", { statut: null });
      egal(new URL(p.url()).pathname, "/", "arrivée après suppression");
      return (await messages(p)).slice(0, 80);
    });
    await a.etape("les pages des autres tiennent sans lui", async () => { for (const adresse of ["/", "/classement", "/equipes", "/factions", "/sessions/r-candidature", "/mini-jeux/duel", "/tournois/r-tournoi-fini"]) await a.aller("zephyr", adresse, { statut: adresse.includes("candidature") ? null : 200 }); });
    await a.etape("sa famille a un responsable encore présent", async () => {
      const t = await texte(await a.aller("nox", "/equipes"));
      verifier(!/Responsable : Ancien membre/.test(t), "la famille reste au nom de « Ancien membre »");
    });
  } },
];
