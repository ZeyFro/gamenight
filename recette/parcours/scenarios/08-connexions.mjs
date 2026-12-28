// Vrais boutons « Se connecter avec Discord » et « Lier mon compte Steam », contre les faux services, et création de tournois par formulaire.
import { allume, BASE, db, egal, id, jusqua, messages, sansAccueil, texte, verifier } from "../commun.mjs";

const connecter = async (a, cle, discordId) => {
  const p = await a.page(cle, { fauxServices: true });
  await p.goto(`${BASE}/`);
  await p.getByRole("button", { name: "Se connecter avec Discord" }).click();
  await p.waitForURL(/^https:\/\/discord\.com\/(api\/)?oauth2\/authorize/);
  await p.locator(`a[href*="membre=${discordId}"]`).click();
  await p.waitForURL((u) => u.href.startsWith(BASE));
  await p.waitForLoadState("networkidle").catch(() => {});
  return p;
};
const session = async (p) => (await p.context().cookies(BASE)).some((c) => /session-token/.test(c.name) && c.value);
const joueursEnBase = () => db.user.count();
const choisirJeu = async (p, nom) => {
  const champ = p.locator("#tournament-game-input");
  await champ.click(); await champ.fill(nom);
  await p.getByRole("option", { name: new RegExp(`^${nom}`) }).or(p.getByRole("button", { name: new RegExp(`^${nom}`) })).first().click();
};

export default [
  { nom: "connexion par le bouton Discord", async jouer(a) {
    await a.etape("un membre se connecte et retrouve son compte", async () => {
      const n = await joueursEnBase(), p = await connecter(a, null, "200000000000000002");
      verifier(await session(p), "aucune session après la connexion");
      egal(await joueursEnBase(), n, "comptes en base");
      await p.goto(`${BASE}/profil`);
      verifier(await p.locator("main").getByText("Zéphyr").first().waitFor({ timeout: 10_000 }).then(() => true, () => false), "le profil n'est pas celui de Zéphyr");
    });
    await a.fermer();
    await a.etape("un joueur parti du serveur est refusé", async () => {
      a.tolerer(/40[13]/);
      const p = await connecter(a, null, "200000000000000019");
      verifier(!await session(p), "une session est ouverte");
      const t = await texte(p, "body");
      verifier(/serveur|membre/i.test(await messages(p)) || /réservé aux membres|pas membre|n’es pas|rejoindre le serveur/i.test(t), `refus non expliqué : ${t.slice(0, 200)}`);
    });
    await a.fermer();
    await a.etape("refuser sur Discord ramène à l'accueil, sans session", async () => {
      const p = await a.page(null, { fauxServices: true });
      await p.goto(`${BASE}/`);
      await p.getByRole("button", { name: "Se connecter avec Discord" }).click();
      await p.getByRole("link", { name: "Refuser" }).click();
      await p.waitForURL((u) => u.href.startsWith(BASE));
      verifier(!await session(p), "une session est ouverte");
      verifier(await p.getByRole("button", { name: /Se connecter|Réessayer|Sign in/ }).or(p.getByRole("link", { name: /Se connecter|Réessayer|accueil/i })).first().isVisible(), "aucun moyen de recommencer");
      return (await texte(p, "body")).slice(0, 120);
    });
  } },
  { nom: "liaison Steam", async jouer(a) {
    const DETOUR = [/steamcommunity\.com\/openid/, /api\/steam\/link/];
    const lier = async (cle, compte) => {
      a.tolerer(...DETOUR); // Contrôlé à part, dans l'étape « le bouton part une seule fois ».
      const p = await a.page(cle, { fauxServices: true });
      await p.goto(`${BASE}/profil/jeux`);
      await sansAccueil(p);
      const lien = p.getByRole("link", { name: "Lier mon compte Steam" });
      await lien.click();
      await p.waitForURL(/^https:\/\/steamcommunity\.com\/openid\/login/);
      await p.getByRole("link", { name: compte }).click();
      await p.waitForURL((u) => u.href.startsWith(`${BASE}/profil/`));
      await p.waitForLoadState("networkidle").catch(() => {});
      return p;
    };
    await a.etape("un nouveau membre lie son compte : jeux importés, partage selon l'interrupteur", async () => {
      const p = await lier("neuf", "76561190000000013");
      verifier((await texte(p)).includes("Bibliothèque Steam importée"), "message d'import absent");
      const u = await db.user.findUniqueOrThrow({ where: { id: id("neuf") } }), jeux = await db.userGame.count({ where: { userId: id("neuf") } });
      egal([u.steamId64, u.steamPlayXpEnabled], ["76561190000000013", allume("STEAM_SHARE_PROMPT_ENABLED")], "compte lié et partage");
      verifier(jeux > 0, "aucun jeu importé");
      egal(await db.xpEvent.count({ where: { userId: id("neuf"), reason: "STEAM_LINK_FIRST" } }), 1, "XP de première liaison");
      return `${jeux} jeux`;
    });
    await a.etape("le bouton part une seule fois vers Steam, sans erreur", async () => {
      await db.user.update({ where: { id: id("neuf") }, data: { steamId64: null } });
      const p = await a.page("neuf", { fauxServices: true }), departs = [];
      const noter = (r) => new URL(r.url()).pathname === "/api/steam/link" && departs.push(r.headers()["next-router-prefetch"] ? "préchargement" : r.headers().rsc ? "RSC" : "page");
      p.on("request", noter);
      await p.goto(`${BASE}/profil/jeux`);
      await p.getByRole("link", { name: "Lier mon compte Steam" }).click();
      await p.waitForURL(/^https:\/\/steamcommunity\.com\/openid\/login/);
      p.off("request", noter);
      egal(departs, ["page"], "départs vers /api/steam/link");
    });
    await a.etape("un compte Steam déjà pris est refusé", async () => {
      await db.user.update({ where: { id: id("neuf") }, data: { steamId64: null } });
      const p = await lier("neuf", "76561190000000002");
      verifier((await texte(p)).includes("La vérification Steam a échoué"), "refus non affiché");
      egal((await db.user.findUniqueOrThrow({ where: { id: id("neuf") } })).steamId64, null, "compte lié");
      egal((await db.user.findUniqueOrThrow({ where: { id: id("zephyr") } })).steamId64, "76561190000000002", "compte de Zéphyr");
    });
  } },
  { nom: "tournoi individuel créé par le formulaire", async jouer(a) {
    await a.etape("créer un tournoi à quatre", async () => {
      const p = await a.aller("zephyr", "/tournois/creer");
      await p.locator("input[name=name]").fill("Coupe du formulaire");
      await choisirJeu(p, "Valheim");
      await p.locator("input[name=maxPlayers][value='4']").check({ force: true });
      await p.getByRole("button", { name: /^Créer le tournoi/ }).click();
      const t = await jusqua(() => db.tournament.findFirst({ where: { name: "Coupe du formulaire" }, include: { game: true } }), "tournoi créé");
      egal([t.game.name, t.maxPlayers, t.status], ["Valheim", 4, "REGISTRATION"], "tournoi");
      await p.waitForURL(new RegExp(`/tournois/${t.id}`));
      verifier((await texte(p)).includes("Coupe du formulaire"), "la page du tournoi ne porte pas son nom");
    });
    await a.etape("un autre joueur le voit et s'inscrit", async () => {
      const t = await db.tournament.findFirst({ where: { name: "Coupe du formulaire" } });
      const p = await a.aller("melodie", `/tournois/${t.id}`);
      await p.getByRole("button", { name: /inscrire|rejoindre/i }).first().click();
      await jusqua(() => db.tournamentParticipant.findFirst({ where: { tournamentId: t.id, userId: id("melodie") } }), "inscription de Mélodie");
    });
  } },
  { nom: "tournoi de familles créé par le formulaire", besoin: ["TOURNAMENT_TEAMS_ENABLED"], async jouer(a) {
    await a.etape("créer un tournoi de familles", async () => {
      const p = await a.aller("zephyr", "/tournois/equipes");
      await p.locator("#tt-name").fill("Tournoi des clans");
      await p.locator("#tt-game").selectOption({ label: "Valheim" });
      await p.locator("#tt-max").fill("4");
      await p.getByRole("button", { name: "Créer", exact: true }).click();
      await p.getByText("Tournoi créé.").waitFor();
      const t = await db.tournament.findFirst({ where: { name: "Tournoi des clans" }, include: { game: true, teamSettings: true } });
      egal([t?.game.name, t?.teamSettings?.maxTeams], ["Valheim", 4], "tournoi");
    });
    await a.etape("un capitaine le voit dans la liste", async () => {
      const p = await a.aller("melodie", "/tournois/equipes");
      await p.getByRole("link", { name: /Tournoi des clans/ }).click();
      await p.waitForURL(/\/tournois\/equipes\/.+/);
      verifier((await texte(p)).includes("Tournoi des clans"), "page du tournoi illisible");
    });
  } },
];
