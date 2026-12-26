// Plusieurs joueurs en même temps : node recette/parcours/simultane.mjs [filtre] [--continuer]
// Chaque clic est préparé dans le navigateur, sa vraie requête est retenue, puis rejouée N fois en parallèle contre l'appli.
import { Arret, Atelier, attendre, BASE, boosters, cartes, db, ecarts, egal, id, jusqua, lancerNavigateur, quantite, redemarrer, semer, solde, verifier } from "./commun.mjs";

const args = process.argv.slice(2);
const filtre = new RegExp(args.find((a) => !a.startsWith("--")) ?? ".", "i");

/** Fait le geste sans l'envoyer : rend la requête prête à partir. */
async function preparer(a, cle, adresse, geste) {
  const page = await a.aller(cle, adresse);
  let prise;
  const retenir = async (route) => {
    const r = route.request();
    if (r.method() !== "POST" || !(r.headers()["next-action"] || r.headers()["content-type"]?.startsWith("multipart/form-data"))) return route.fallback();
    const entetes = await r.allHeaders();
    prise ??= { url: r.url(), corps: r.postDataBuffer(), entetes: Object.fromEntries(Object.entries(entetes).filter(([n]) => !n.startsWith(":") && !["host", "content-length", "connection", "accept-encoding"].includes(n))) };
    return route.abort("aborted");
  };
  await page.route("**/*", retenir);
  await geste(page);
  await jusqua(() => prise, `requête de ${cle} sur ${adresse}`);
  await page.unroute("**/*", retenir);
  return prise;
}
/** Envoie toutes les requêtes au même instant ; aucune ne doit tomber en 5xx. */
async function tirer(...requetes) {
  const statuts = await Promise.all(requetes.flat().map(async ({ url, corps, entetes }) => {
    const r = await fetch(url, { method: "POST", headers: entetes, body: corps, redirect: "manual" });
    await r.arrayBuffer();
    return r.status;
  }));
  await attendre(700); // le travail différé (after) se termine
  egal(statuts.filter((s) => s >= 500), [], "réponses 5xx");
  verifier(statuts.some((s) => s < 400), `aucune requête acceptée (${statuts.join(", ")})`);
  return statuts.length;
}
const fois = (n, r) => Array.from({ length: n }, () => r);
const dansFenetre = (page, nom) => page.getByRole("dialog").getByRole("button", { name: nom }).last().click();
const accepter = async (p) => { await p.getByRole("button", { name: "Accepter", exact: true }).first().click(); await dansFenetre(p, "Échanger"); };
const totalCartes = async () => (await db.cardInventory.aggregate({ _sum: { quantity: true } }))._sum.quantity;

const essais = [
  { nom: "échange accepté huit fois", async jouer(a) {
    const total = await totalCartes(), v = [await quantite("zephyr", "r-carte-01"), await quantite("zephyr", "r-carte-03")];
    const n = await tirer(fois(8, await preparer(a, "zephyr", "/cartes/echanges", accepter)));
    egal([await quantite("zephyr", "r-carte-01"), await quantite("zephyr", "r-carte-03")], [v[0] - 1, v[1] + 1], "stocks de Zéphyr");
    egal(await totalCartes(), total, "cartes au total");
    return `${n} requêtes, un seul échange`;
  } },
  { nom: "échange accepté et retiré au même instant", async jouer(a) {
    const total = await totalCartes(), avant = await quantite("zephyr", "r-carte-03");
    const oui = await preparer(a, "zephyr", "/cartes/echanges", accepter);
    const non = await preparer(a, "slime", "/cartes/echanges", async (p) => { await p.getByRole("button", { name: "Annuler l’offre" }).first().click(); await dansFenetre(p, /Annuler|Retirer/); });
    await tirer([oui, non, oui, non]);
    const { status } = await db.cardTrade.findUnique({ where: { id: "r-offre" } });
    egal(await quantite("zephyr", "r-carte-03"), avant + (status === "ACCEPTED" ? 1 : 0), `carte reçue (offre ${status})`);
    egal(await totalCartes(), total, "cartes au total");
    return status;
  } },
  { nom: "150 XP, dix achats de booster", async jouer(a) {
    const avant = await boosters("cobalt");
    await tirer(fois(10, await preparer(a, "cobalt", "/cartes", async (p) => {
      await p.getByRole("button", { name: /^Acheter/ }).first().click();
      const c = p.getByRole("dialog").getByRole("button", { name: /Acheter|Confirmer/ });
      if (await c.waitFor({ timeout: 3000 }).then(() => true, () => false)) await c.last().click();
    })));
    egal([await solde("cobalt"), await boosters("cobalt") - avant], [0, 1], "solde et boosters gagnés");
  } },
  { nom: "même objet de boutique acheté dix fois", async jouer(a) {
    const debits = () => db.xpEvent.count({ where: { userId: id("zephyr"), amount: { lt: 0 } } }), avant = [await solde("zephyr"), await debits()];
    let prix;
    await tirer(fois(10, await preparer(a, "zephyr", "/profil/boutique", async (p) => {
      const t = p.locator(".v6-tile"), b = p.locator("#essayage").getByRole("button", { name: /^Acheter/ });
      for (let i = 0; i < await t.count(); i++) { await t.nth(i).click(); await attendre(120); if (await b.count() && await b.first().isEnabled()) break; }
      prix = Number((await b.first().innerText()).replace(/\D/g, ""));
      await b.first().click(); await dansFenetre(p, "Confirmer");
    })));
    egal(await debits(), avant[1] + 1, "lignes de débit");
    verifier(!prix || avant[0] - await solde("zephyr") === prix, `débit de ${avant[0] - await solde("zephyr")} pour un prix de ${prix}`);
    return `${prix} XP débités une fois`;
  } },
  { nom: "dernier booster ouvert dix fois", async jouer(a) {
    const avant = [await boosters("melodie"), await cartes("melodie"), await db.boosterOpening.count({ where: { userId: id("melodie") } })];
    egal(avant[0], 1, "boosters au départ");
    await tirer(fois(10, await preparer(a, "melodie", "/cartes", (p) => p.getByRole("button", { name: /^Ouvrir un booster/ }).first().click())));
    egal([await boosters("melodie"), await cartes("melodie"), await db.boosterOpening.count({ where: { userId: id("melodie") } })], [0, avant[1] + 5, avant[2] + 1], "boosters, cartes, ouvertures");
  } },
  { nom: "coffre du jour ouvert dix fois", async jouer(a) {
    const avant = await boosters("kenan");
    await tirer(fois(10, await preparer(a, "kenan", "/missions", (p) => p.getByRole("button", { name: /Ouvrir le coffre/ }).first().click())));
    egal(await boosters("kenan"), avant + 1, "boosters");
  } },
  { nom: "paliers du pass réclamés en rafale", async jouer(a) {
    const un = await preparer(a, "zephyr", "/pass", (p) => p.getByRole("button", { name: /^Récupérer le palier 1 / }).click());
    const tout = await preparer(a, "zephyr", "/pass", (p) => p.getByRole("button", { name: /^Récupérer mes \d+ récompenses/ }).click());
    await tirer(fois(4, un), fois(5, tout));
    const paliers = await db.seasonPassClaim.findMany({ where: { userId: id("zephyr") } });
    egal(new Set(paliers.map((l) => l.tier)).size, paliers.length, "paliers distincts");
    const attendu = paliers.filter((l) => l.kind === "BOOSTER").reduce((n, l) => n + l.amount, 0);
    return `${paliers.length} paliers, ${attendu} boosters`;
  } },
  { nom: "votes de quatre joueurs, trois fois chacun", async jouer(a) {
    const requetes = [];
    for (const cle of ["zephyr", "melodie", "slime", "kenan"]) {
      await db.vote.deleteMany({ where: { userId: id(cle), proposal: { sessionId: "r-vote-publique" } } });
      requetes.push(...fois(3, await preparer(a, cle, "/sessions/r-vote-publique", (p) => p.getByRole("button", { name: /^Voter/ }).first().click())));
    }
    await tirer(requetes);
    for (const cle of ["zephyr", "melodie", "slime", "kenan"]) verifier(await db.vote.count({ where: { userId: id(cle), proposal: { sessionId: "r-vote-publique" } } }) <= 1, `${cle} compte plus d'une voix`);
    return `${await db.vote.count({ where: { proposal: { sessionId: "r-vote-publique" } } })} voix en base`;
  } },
  { nom: "finale : deux vainqueurs déclarés ensemble", async jouer(a) {
    const requetes = [];
    for (const nom of ["Mélodie gagne", "Zéphyr gagne"]) requetes.push(...fois(4, await preparer(a, "zephyr", "/tournois/r-tournoi-finale", (p) => p.getByRole("button", { name: nom }).click())));
    await tirer(requetes);
    const gains = await jusqua(async () => { const g = await db.xpEvent.findMany({ where: { reason: "TOURNAMENT_RESULT", sourceId: { startsWith: "r-tournoi-finale" } } }); return g.length >= 4 && g; }, "gains versés");
    const { championId } = await db.tournament.findUnique({ where: { id: "r-tournoi-finale" } });
    egal([...gains.map((g) => g.amount)].sort((x, y) => y - x), [200, 100, 50, 50], "gains");
    egal(gains.find((g) => g.amount === 200).userId, championId, "gain du champion");
    return `champion ${championId}`;
  } },
  { nom: "dernier doublon recyclé dix fois", async jouer(a) {
    const avant = await quantite("zephyr", "r-carte-07"), f = async () => (await db.fragmentBalance.findFirst({ where: { userId: id("zephyr"), rarity: "EPIC" } }))?.amount ?? 0, depart = await f();
    egal(avant, 2, "exemplaires au départ");
    await tirer(fois(10, await preparer(a, "zephyr", "/cartes/atelier", async (p) => {
      await p.getByRole("button", { name: /^Recycler/ }).first().click();
      await p.getByRole("button", { name: /Creeper n° 8 / }).first().click();
      await dansFenetre(p, /^Recycler/);
    })));
    egal([await quantite("zephyr", "r-carte-07"), await f()], [1, depart + 20], "exemplaires et fragments");
  } },
  { nom: "deux duels croisés puis deux ordres ensemble", async jouer(a) {
    const lancer = (cle, contre) => preparer(a, cle, "/mini-jeux/duel", async (p) => { await p.getByLabel("Ton adversaire").selectOption({ label: contre }); await p.getByRole("button", { name: "Lancer le duel" }).click(); });
    const x = await lancer("zephyr", "Mélodie"), y = await lancer("melodie", "Zéphyr"), avant = new Set((await db.gameDuel.findMany({ select: { id: true } })).map((d) => d.id));
    await tirer(fois(4, x), fois(4, y));
    const nes = (await db.gameDuel.findMany()).filter((d) => !avant.has(d.id));
    egal(nes.length, 1, "duels ouverts entre les deux joueurs");
    const total = await totalCartes();
    const jouer = (cle) => preparer(a, cle, "/mini-jeux/duel", async (p) => { for (const i of [0, 1, 2]) { await p.locator("button[aria-pressed]").nth(i).click(); await attendre(120); } await p.getByRole("button", { name: /^Valider mon ordre/ }).click(); });
    const u = await jouer("zephyr"), v = await jouer("melodie");
    await tirer(fois(3, u), fois(3, v));
    const d = await db.gameDuel.findUnique({ where: { id: nes[0].id } });
    egal([d.status, await totalCartes()], ["DONE", total], "état du duel et cartes au total");
  } },
  { nom: "une place dans la soirée publique, six arrivées", async jouer(a) {
    const requetes = [];
    for (const cle of ["nox", "fantine", "gaspard"]) requetes.push(...fois(2, await preparer(a, cle, "/sessions", (p) => p.getByRole("button", { name: "Rejoindre" }).first().click())));
    await tirer(requetes);
    const doubles = await db.$queryRaw`SELECT "sessionId", "userId" FROM "SessionInvite" WHERE status = 'ACTIVE' GROUP BY 1, 2 HAVING count(*) > 1`;
    egal(doubles, [], "invitations en double");
  } },
].filter(({ nom }) => filtre.test(nom));

const navigateur = await lancerNavigateur();
const ko = [];
try {
  redemarrer();
  await fetch(`${BASE}/`);
  for (const { nom, jouer } of essais) {
    semer();
    const a = new Atelier(navigateur, { continuer: args.includes("--continuer") });
    a.scenario = "simultané";
    try {
      await a.etape(nom, async () => {
        a.tolerer(/ERR_FAILED|Failed to fetch|NetworkError|Failed to load resource/i); // le geste retenu échoue exprès côté navigateur
        const constat = await jouer(a);
        egal(await ecarts(), [], "invariants");
        return constat;
      });
    } finally { ko.push(...a.bilan.ko); await a.fermer(); }
  }
} catch (erreur) { if (!(erreur instanceof Arret)) throw erreur; } finally { await navigateur.close(); await db.$disconnect(); }
console.log(ko.length ? `Bilan : ${ko.length} KO.` : `Bilan : ${essais.length} essais simultanés OK.`);
process.exitCode = ko.length ? 1 : 0;
