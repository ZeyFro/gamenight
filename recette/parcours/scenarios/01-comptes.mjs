import { attendre, db, egal, id, jusqua, messages, sansAccueil, texte, verifier } from "../commun.mjs";
import { ouvertes } from "../pages.mjs";

export default [
  { nom: "visiteur", async jouer(a) {
    await a.etape("l'accueil propose la connexion Discord", async () => {
      const p = await a.aller(null, "/");
      verifier(await p.getByRole("button", { name: /Discord/ }).isVisible(), "bouton de connexion absent");
    });
    await a.etape("les pages protégées renvoient à l'accueil", async () => {
      for (const adresse of ouvertes(["/cartes", "/sessions/r-vote-publique", "/potes/r-zephyr", "/pass", "/profil/compte"])) {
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
    await a.etape("les pages légales restent ouvertes", async () => { for (const adresse of ouvertes(["/mentions-legales", "/confidentialite", "/conditions"])) await a.aller(null, adresse); });
    await a.etape("un compte sans serveur ne voit rien du groupe", async () => {
      const p = await a.aller("seul", "/sessions", { statut: null });
      verifier(!/Forage de demain|On joue à quoi/.test(await texte(p, "body")), "soirée visible sans serveur");
    });
  } },

  { nom: "nouveau membre", besoins: {
    "il rejoint la soirée publique": ["SESSION_VISIBILITY_ENABLED"],
  }, async jouer(a) {
    await a.etape("l'accueil et chaque écran vide s'affichent", async () => {
      for (const adresse of ouvertes(["/", "/bienvenue", "/cartes", "/cartes/album", "/cartes/atelier", "/cartes/echanges", "/missions", "/pass", "/factions", "/profil", "/profil/badges", "/bilan", "/mini-jeux/duel", "/notifications", "/tower"])) await a.aller("neuf", adresse);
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

  { nom: "potes et carte d'amitié", besoin: ["POTES_FRIENDS_ENABLED"], besoins: {
    "la carte d'amitié compte les soirées communes": ["FRIEND_CARD_ENABLED"],
    "profil masqué et profil d'un autre serveur : introuvables": ["PROFILE_VISIBILITY_ENABLED"],
    "masquer son profil": ["PROFILE_VISIBILITY_ENABLED"],
    "constat : profil masqué dans la liste « inviter » (#1173, comportement à décider)": ["PROFILE_VISIBILITY_ENABLED"],
  }, async jouer(a) {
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
    await a.etape("constat : profil masqué dans la liste « inviter » (#1173, comportement à décider)", async () => {
      const p = await a.aller("melodie", "/sessions/r-vote-privee/invites");
      return /Masqu/.test(await p.locator("main").innerHTML()) ? "encore proposé" : "plus proposé";
    });
  } },

  { nom: "notifications", besoins: {
    "tout marquer comme lu": ["NOTIFICATION_CENTER_ENABLED"],
  }, async jouer(a) {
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

  { nom: "réglages et apparence", besoins: {
    "passer en clair puis revenir en sombre": ["NEW_DESIGN_ENABLED"],
    "statut du moment visible par un ami": ["PROFILE_HIGHLIGHTS_ENABLED", "V6_ENABLED"],
    "exporter ses données, sans celles des autres": ["ACCOUNT_DELETION_ENABLED"],
  }, async jouer(a) {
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
];
