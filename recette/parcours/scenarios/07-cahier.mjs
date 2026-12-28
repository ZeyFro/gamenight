// Lignes du cahier essayées une par une (docs/RECETTE_V6.md donne l'attendu). E05, R01, R02, R05 et R06 : ../steam.mjs.
import { attendre, db, egal, id, jusqua, preparer, serveur, solde, texte, tirer, verifier } from "../commun.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { joueur } from "../../donnees/joueurs.mjs";

const stats = async (cle, data) => db.communityMemberStats.updateMany({ where: { userId: id(cle), communityId: await serveur() }, data });
const xpDuNiveau = (n) => 50 * (n - 1) ** 2;
/** Règle les étages d'un joueur, comme après des défis validés. */
const etages = async (cle, n) => {
  const communityId = await serveur();
  await db.towerChallengeProgress.upsert({ where: { communityId_userId: { communityId, userId: id(cle) } }, create: { communityId, userId: id(cle), floorsClimbed: BigInt(n) }, update: { floorsClimbed: BigInt(n) } });
};
/** Défis solo validés et récompensés à l'instant (donc cette saison). */
const defisValides = async (cle, n) => {
  const { communityId, definitionId, title, instructions, rewardFloors } = await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: "r-essai-vote" } });
  for (let i = 0; i < n; i++) {
    const quand = new Date(Date.now() - (i + 1) * 60_000), requestKey = `valide-${cle}-${i}`;
    await db.towerChallengeAttempt.create({ data: { id: `r-${requestKey}`, communityId, definitionId, title, instructions, rewardFloors, requestKey, userId: id(cle), status: "APPROVED", assignedAt: quand, expiresAt: new Date(quand.getTime() + 48 * 3600e3), rewardedAt: quand } });
  }
};
const ongletFerme = (p) => p.getByRole("group", { name: "Type d’objet" }).getByRole("button", { name: /\(fermé\)/ });
const acheter = (p) => p.locator("#essayage").getByRole("button", { name: /^Acheter/ });

export default [
  { nom: "E02 rangs de la Tour", besoin: ["TOWER_CHALLENGES_ENABLED"], async jouer(a) {
    for (const [n, defis, rang] of [[0, 0, "Régulier"], [14, 0, "Régulier"], [15, 0, "Ranker"], [50, 0, "Ranker"], [100, 0, "Irrégulier"], [175, 0, "Examinateur"], [275, 0, "Gardien"], [400, 0, "Grande Famille"], [50, 5, "High Ranker"]]) {
      await a.etape(`${n} étages${defis ? ` et ${defis} défis dans la saison` : ""} : ${rang}`, async () => {
        await etages("perle", n);
        if (defis) await defisValides("perle", defis);
        const moi = await a.aller("perle", "/tower");
        egal((await moi.getByText("Ton grade Tower :").locator("xpath=following-sibling::*[1]").innerText()).replace("Rang The Tower :", "").trim(), rang, "rang affiché à Perle");
        const fiche = await a.aller("zephyr", `/potes/${id("perle")}`), t = await texte(fiche, "body");
        verifier(new RegExp(`(^|[^\\p{L}])${rang}([^\\p{L}]|$)`, "u").test(rang === "Ranker" ? t.replace(/High Ranker/g, "") : t), `la fiche vue par Zéphyr n'affiche pas ${rang}`);
      });
    }
    await a.etape("le propriétaire est King of the Tower, même à 0 étage", async () => {
      // Perle prend, dans la base de recette seulement, l'identifiant du propriétaire écrit dans le code testé.
      const code = process.env.GN_CODE || fileURLToPath(new URL("../../..", import.meta.url));
      const proprietaire = /OWNER_DISCORD_ID = "(\d+)"/.exec(readFileSync(join(code, "src/lib/tower-config.ts"), "utf8"))[1], perle = joueur("perle"), avant = perle.discordId;
      try {
        await etages("perle", 0);
        await db.user.update({ where: { id: id("perle") }, data: { discordId: proprietaire } });
        perle.discordId = proprietaire;
        await a.fermer(); // session de Perle à refaire
        const moi = await a.aller("perle", "/tower");
        egal((await moi.getByText("Ton grade Tower :").locator("xpath=following-sibling::*[1]").innerText()).replace("Rang The Tower :", "").trim(), "King of the Tower", "rang affiché au propriétaire");
      } finally {
        perle.discordId = avant;
        await db.user.update({ where: { id: id("perle") }, data: { discordId: avant } });
        await a.fermer();
      }
    });
  } },
  { nom: "E03 et V09 grades et seuils", besoin: ["V6_ENABLED", "NEW_DESIGN_ENABLED"], async jouer(a) {
    const echelle = (p) => p.locator(".v6-ladder li");
    await a.etape("les six seuils sont 1, 4, 10, 20, 35 et 60", async () => {
      const p = await a.aller("perle", "/profil");
      const lus = (await echelle(p).allInnerTexts()).map((t) => t.replace(/\s+/g, " ").match(/([A-ZÉ][\p{L}]+) Niveau (\d+)/u)?.slice(1).join(" "));
      egal(lus, ["Bronze 1", "Argent 4", "Or 10", "Platine 20", "Diamant 35", "Légende 60"], "échelle des grades");
      return lus.join(", ");
    });
    for (const [niveau, sous, grade] of [[4, "Bronze", "Argent"], [10, "Argent", "Or"], [20, "Or", "Platine"], [35, "Platine", "Diamant"], [60, "Diamant", "Légende"]])
      await a.etape(`${xpDuNiveau(niveau)} XP : niveau ${niveau}, grade ${grade} ; un point de moins : ${sous}`, async () => {
        for (const [xp, n, attendu] of [[xpDuNiveau(niveau) - 1, niveau - 1, sous], [xpDuNiveau(niveau), niveau, grade]]) {
          await stats("perle", { xpLifetime: xp });
          const p = await a.aller("perle", "/profil");
          verifier((await echelle(p).and(p.locator("[aria-current=step]")).innerText()).includes(attendu), `${xp} XP : grade ${attendu} non signalé`);
          verifier((await p.locator(".v6-cover-id").innerText()).replace(/\s+/g, " ").includes(`Niveau ${n} `), `${xp} XP : niveau ${n} non affiché`);
        }
      });
  } },
  { nom: "R08 trois missions par jour", besoin: ["MISSIONS_ENABLED", "V6_ENABLED"], async jouer(a) {
    const { jour } = await import("../outils-temps.mjs");
    for (const cle of ["perle", "gaspard", "neuf"]) await a.etape(`trois missions différentes pour ${cle}`, async () => {
      await a.aller(cle, "/missions");
      const m = await jusqua(async () => { const l = await db.missionAssignment.findMany({ where: { userId: id(cle), scope: "DAILY", periodKey: jour(0) } }); return l.length && l; }, "missions du jour");
      egal([m.length, new Set(m.map((x) => x.missionType)).size], [3, 3], "missions du jour, types différents");
      verifier(await db.missionAssignment.count({ where: { userId: id(cle), scope: "WEEKLY", status: "ACTIVE" } }) > 0, "aucune mission de la semaine");
      return m.map((x) => x.missionType).join(", ");
    });
  } },
  { nom: "S02 guerre des factions", besoin: ["FACTION_WAR_ENABLED", "V6_ENABLED"], async jouer(a) {
    const lire = async () => { const t = (await texte(await a.aller("perle", "/factions"))).replace(/\s+/g, " "); return Number(/(\d+) ?\/ ?50 points/.exec(t)?.[1]); };
    await a.etape("deux familles, deux membres à 50 points chacune : la corde s'affiche, la moyenne est juste", async () => {
      await db.missionAssignment.updateMany({ where: { status: "COMPLETED" }, data: { status: "ACTIVE", completedAt: null } });
      await db.towerChallengeAttempt.updateMany({ where: { status: "APPROVED" }, data: { rewardedAt: new Date(Date.now() - 60 * 86_400_000) } });
      await db.xpEvent.updateMany({ where: { reason: { in: ["STEAM_PLAY", "SESSION_VALIDATED_BONUS"] } }, data: { createdAt: new Date(Date.now() - 60 * 86_400_000) } });
      await db.factionWar.updateMany({ where: { closedAt: null }, data: { countsFrom: new Date(Date.now() - 3 * 86_400_000), startAt: new Date(Date.now() - 3 * 86_400_000) } });
      const p = await a.aller("perle", "/factions");
      verifier(/Aucune famille n’est encore en lice/.test(await texte(p)), "une famille est en lice sans aucun point");
      const communityId = await serveur();
      // Soirées validées : 25 points l'une. Renards 50 et 50 (moyenne 50), Loups 100 et 50 (moyenne 75).
      const gain = (cle, n, jours) => db.xpEvent.create({ data: { communityId, userId: id(cle), reason: "SESSION_VALIDATED_BONUS", amount: 0, sourceId: `s02-${cle}-${jours}-${n}`, createdAt: new Date(Date.now() - jours * 86_400_000) } });
      for (const [cle, jours] of [["zephyr", 1], ["slime", 1], ["melodie", 1], ["melodie", 2], ["yuichiro", 1]]) for (const n of [1, 2]) await gain(cle, n, jours);
      const corde = (await a.aller("perle", "/factions")).getByRole("img", { name: /En tête|Égalité/ });
      const lu = await corde.getAttribute("aria-label");
      verifier(lu === "En tête : Les Loups, 75 contre 50 pour Les Renards.", `corde inattendue : ${lu}`);
      return lu;
    });
    await a.etape("plus de 50 points dans la journée : le compteur s'arrête à 50", async () => {
      const communityId = await serveur(), avant = await lire();
      egal(avant, 0, "points de Perle avant");
      for (let n = 0; n < 3; n++) await db.xpEvent.create({ data: { communityId, userId: id("perle"), reason: "SESSION_VALIDATED_BONUS", amount: 0, sourceId: `s02-perle-${n}`, createdAt: new Date() } });
      egal(await lire(), 50, "points de Perle après 75 points gagnés");
    });
  } },
  { nom: "T02 chances des six raretés", besoin: ["TCG_ENABLED", "V6_ENABLED"], async jouer(a) {
    await a.etape("les six chances, dans l'ordre, chacune sa couleur", async () => {
      const p = await a.aller("zephyr", "/cartes"), liste = p.locator("h2", { hasText: "Tes chances, par carte" }).locator("xpath=following-sibling::dl[1]/div");
      const lues = (await liste.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
      egal(lues, ["Commune 69,7 %", "Rare 22 %", "Épique 6 %", "Légendaire 2 %", "Mythique 0,2 %", "Sommet 0,1 %"], "chances");
      const couleurs = await liste.evaluateAll((l) => l.map((e) => { const s = getComputedStyle(e), t = getComputedStyle(e.querySelector("dt")); return [t.color, s.borderColor, s.backgroundColor, s.backgroundImage, getComputedStyle(e, "::before").backgroundColor].join("|"); }));
      egal(new Set(couleurs).size, 6, "couleurs différentes");
      return lues.join(", ");
    });
  } },
  { nom: "V07 objets des étages", besoin: ["TOWER_COSMETICS_ENABLED", "PROFILE_CUSTOMIZATION_ENABLED", "TOWER_CHALLENGES_ENABLED", "NOTIFICATION_EXECUTOR_ENABLED"], async jouer(a) {
    const { tache } = await import("../outils-temps.mjs");
    const donnes = (cle) => db.profileEntitlement.findMany({ where: { userId: id(cle), reason: "étage de la Tour" }, select: { key: true } }).then((l) => l.map((x) => x.key).sort());
    await a.etape("57 étages : les objets arrivent seuls, sans XP, une seule fois", async () => {
      await db.profileEntitlement.deleteMany({ where: { userId: { in: [id("zephyr"), id("perle")] }, source: "EARNED" } });
      await etages("zephyr", 57); await etages("perle", 9);
      const xp = await db.xpEvent.count();
      tache("notification-executor");
      const recus = await jusqua(async () => { const l = await donnes("zephyr"); return l.length && l; }, "objets de Zéphyr", 20_000);
      tache("notification-executor"); await attendre(1500);
      egal(await donnes("zephyr"), recus, "objets après un second passage");
      egal(await donnes("perle"), [], "objets à 9 étages");
      egal(await db.xpEvent.count(), xp, "lignes d'XP");
      // Étages 10, 10, 15, 20, 25, 30, 40, 50, et la couleur du grade Ranker (15 étages).
      egal(recus, ["card-tower", "ptitle-climber", "ptitle-regular", "aura-lucioles", "ptitle-wayfarer", "fx-flames-ranker", "name-engraved", "name-sparks", "name-gold"].sort(), "objets pour 57 étages");
      return recus.join(", ");
    });
    await a.etape("ils sont dans « À moi », sans prix, et se portent", async () => {
      const avant = await solde("zephyr"), p = await a.aller("zephyr", "/profil/boutique");
      await p.getByRole("button", { name: "À moi", exact: true }).click();
      const onglets = p.getByRole("group", { name: "Type d’objet" }).getByRole("button"), vus = [];
      let porte = "";
      for (let i = 0; i < await onglets.count(); i++) {
        await onglets.nth(i).click(); await attendre(150);
        for (const nom of ["Étages de la Tour", "Lucioles"]) {
          const t = p.locator(".v6-tile").filter({ hasText: nom });
          if (!await t.count()) continue;
          const lu = (await t.first().innerText()).replace(/\s+/g, " ");
          verifier(!/\d+ XP/.test(lu), `prix affiché sur un objet gagné : ${lu}`);
          vus.push(nom);
          if (porte) continue;
          await t.first().click();
          await p.locator("#essayage").getByRole("button", { name: "Porter", exact: true }).click();
          await p.getByText(`Tu portes ${nom}.`).first().waitFor();
          porte = nom;
        }
      }
      egal([...new Set(vus)].sort(), ["Lucioles", "Étages de la Tour"].sort(), "objets des étages 10 et 20");
      egal(await solde("zephyr"), avant, "solde après avoir porté l'objet");
      return `porté : ${porte}`;
    });
  } },
  { nom: "V08 rayon fermé", besoin: ["GRADE_SHELVES_ENABLED", "PROFILE_CUSTOMIZATION_ENABLED"], async jouer(a) {
    const debits = () => db.xpEvent.count({ where: { userId: id("zephyr"), amount: { lt: 0 } } });
    let requete, article;
    await a.etape("grade Bronze, 7 340 XP en poche : cadenas, phrase et aucun bouton d'achat", async () => {
      await stats("zephyr", { xpLifetime: 100 });
      const p = await a.aller("zephyr", "/profil/boutique"), n = await ongletFerme(p).count(), vus = [];
      verifier(n > 0, "aucun onglet fermé pour un grade Bronze");
      for (let i = 0; i < n; i++) {
        await ongletFerme(p).nth(i).click(); await attendre(150);
        const phrase = (await p.locator(".v6-shop-locked").innerText()).replace(/\s+/g, " ");
        verifier(/^Rayon fermé\. S’ouvre au grade (Argent|Or|Platine) \(niveau (4|10|20)\)/.test(phrase), `phrase inattendue : ${phrase}`);
        const t = p.locator(".v6-tile");
        for (let j = 0; j < Math.min(6, await t.count()); j++) { await t.nth(j).click(); await attendre(80); egal(await acheter(p).count(), 0, "bouton Acheter dans un rayon fermé"); }
        vus.push(phrase.match(/grade (\p{L}+)/u)[1]);
      }
      return `${n} rayons fermés (${vus.join(", ")})`;
    });
    await a.etape("la vraie requête d'achat, envoyée directement, est refusée sans débit", async () => {
      await stats("zephyr", { xpLifetime: xpDuNiveau(20) });
      requete = await preparer(a, "zephyr", "/profil/boutique", async (p) => {
        egal(await ongletFerme(p).count(), 0, "onglets fermés au grade Platine");
        const onglets = p.getByRole("group", { name: "Type d’objet" }).getByRole("button");
        for (let i = 0; i < await onglets.count(); i++) {
          if (/^(Titre|Couleur|Style)/.test(await onglets.nth(i).innerText())) continue;
          await onglets.nth(i).click(); await attendre(150);
          const t = p.locator(".v6-tile").filter({ hasText: /\d XP/ });
          for (let j = 0; j < await t.count(); j++) {
            await t.nth(j).click(); await attendre(120);
            if (!await acheter(p).count() || !await acheter(p).first().isEnabled()) continue;
            article = (await t.nth(j).innerText()).replace(/\s+/g, " ");
            await acheter(p).first().click();
            return p.getByRole("dialog").getByRole("button", { name: "Confirmer" }).click();
          }
        }
        throw new Error("aucun article à vendre dans un rayon au-dessus de Bronze");
      });
      await stats("zephyr", { xpLifetime: 100 });
      const avant = [await solde("zephyr"), await debits(), await db.communityMemberCosmetic.count(), await db.shopPurchase.count()];
      await tirer(requete, requete);
      egal([await solde("zephyr"), await debits(), await db.communityMemberCosmetic.count(), await db.shopPurchase.count()], avant, `achat direct de « ${article} »`);
      return article;
    });
    await a.etape("la même requête passe une fois le grade atteint", async () => {
      await stats("zephyr", { xpLifetime: xpDuNiveau(20) });
      const avant = [await solde("zephyr"), await debits()];
      await tirer(requete);
      egal(await debits(), avant[1] + 1, "lignes de débit (la requête rejouée doit être valable)");
      return `${await solde("zephyr") - avant[0]} XP`;
    });
  } },
];
