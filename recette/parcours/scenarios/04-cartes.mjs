import { attendre, boosters, cartes, db, egal, id, jusqua, messages, quantite, solde, texte, verifier } from "../commun.mjs";

const fragments = async (cle, rarity) => (await db.fragmentBalance.findFirst({ where: { userId: id(cle), rarity } }))?.amount ?? 0;

export default [
  { nom: "missions et coffre", besoin: ["MISSIONS_ENABLED", "TCG_ENABLED"], async jouer(a) {
    await a.etape("ouvrir un booster termine la dernière mission du jour", async () => {
      const p = await a.aller("zephyr", "/missions");
      verifier(/mission/i.test(await texte(p)), "écran des missions vide");
      const anciennes = await db.boosterOpening.findMany({ where: { userId: id("zephyr") } });
      const avant = { cartes: await cartes("zephyr"), boosters: await boosters("zephyr") };
      const q = await a.aller("zephyr", "/cartes");
      await q.getByRole("button", { name: /^Ouvrir un booster/ }).first().click();
      const deja = new Set(anciennes.map((x) => x.id)), o = await jusqua(async () => (await db.boosterOpening.findMany({ where: { userId: id("zephyr") } })).find((x) => !deja.has(x.id)), "ouverture");
      await jusqua(async () => (await boosters("zephyr")) === avant.boosters - 1, "un seul booster débité");
      egal(await cartes("zephyr"), avant.cartes + o.cards.length, "cartes reçues");
      const passer = q.getByRole("button", { name: /Passer/ });
      if (await passer.waitFor({ timeout: 4000 }).then(() => true, () => false)) await passer.click().catch(() => {});
      return `${o.cards.length} cartes`;
    });
    await a.etape("ouvrir le coffre du jour, une seule fois", async () => {
      const avant = await boosters("zephyr");
      const p = await a.aller("zephyr", "/missions");
      await p.getByRole("button", { name: /Ouvrir le coffre/ }).first().click();
      const debut = Date.now() - 60_000;
      const lignes = await jusqua(async () => { const l = await db.boosterLedger.findMany({ where: { userId: id("zephyr"), source: "MISSION_CHEST", createdAt: { gt: new Date(debut) } } }); return l.length && l; }, "coffre au registre");
      await jusqua(async () => (await boosters("zephyr")) === avant + lignes.length, "boosters crédités");
      const q = await a.aller("zephyr", "/missions");
      const jour = q.getByRole("group").filter({ hasText: /jour/i }).first();
      egal(await jour.getByRole("button", { name: /Ouvrir le coffre/ }).count(), 0, "coffre encore proposé");
      return `+${lignes.length}`;
    });
  } },

  { nom: "pass de saison", besoin: ["SEASON_PASS_ENABLED", "V6_ENABLED"], async jouer(a) {
    await a.etape("récupérer un palier, puis tous les autres", async () => {
      const p = await a.aller("zephyr", "/pass");
      await p.getByRole("button", { name: /^Récupérer le palier 1 / }).click();
      await jusqua(async () => (await db.seasonPassClaim.count({ where: { userId: id("zephyr") } })) === 1, "palier 1 récupéré");
      const q = await a.aller("zephyr", "/pass");
      await q.getByRole("button", { name: /^Récupérer mes \d+ récompenses/ }).click();
      const n = await jusqua(async () => { const k = await db.seasonPassClaim.count({ where: { userId: id("zephyr") } }); return k >= 20 && k; }, "tous les paliers récupérés");
      return `${n} paliers`;
    });
    await a.etape("un joueur sans point n'a rien à récupérer", async () => {
      const p = await a.aller("neuf", "/pass");
      egal(await p.getByRole("button", { name: /^Récupérer/ }).count(), 0, "bouton de récupération");
    });
  } },

  { nom: "boutique et essayage", besoin: ["PROFILE_CUSTOMIZATION_ENABLED", "V6_ENABLED"], async jouer(a) {
    await a.etape("essayer ne débite rien", async () => {
      const avant = await solde("zephyr"), p = await a.aller("zephyr", "/profil/boutique");
      const t = p.locator(".v6-tile");
      for (let i = 0; i < Math.min(4, await t.count()); i++) { await t.nth(i).click(); await attendre(150); }
      egal(await solde("zephyr"), avant, "solde après essai");
      return `${await t.count()} objets`;
    });
    await a.etape("acheter un objet puis le porter", async () => {
      const p = await a.page("zephyr"), avant = await solde("zephyr"), debits = await db.xpEvent.count({ where: { userId: id("zephyr"), amount: { lt: 0 } } });
      const t = p.locator(".v6-tile"), acheter = p.locator("#essayage").getByRole("button", { name: /^Acheter/ });
      let trouve = false;
      for (let i = 0; i < await t.count() && !trouve; i++) { await t.nth(i).click(); await attendre(120); trouve = await acheter.count() > 0 && await acheter.first().isEnabled(); }
      verifier(trouve, "aucun objet achetable avec 7 340 XP");
      await acheter.first().click();
      await p.getByRole("dialog").getByRole("button", { name: "Confirmer" }).click();
      const apres = await jusqua(async () => { const s = await solde("zephyr"); return s < avant && s; }, "solde débité");
      egal(await db.xpEvent.count({ where: { userId: id("zephyr"), amount: { lt: 0 } } }), debits + 1, "lignes de débit");
      const porter = p.getByRole("button", { name: "Porter", exact: true }).first();
      if (await porter.waitFor({ timeout: 6000 }).then(() => true, () => false)) await porter.click();
      await attendre(1200);
      return `${apres - avant} XP ; ${(await messages(p)).slice(0, 80)}`;
    });
    await a.etape("solde insuffisant : aucun achat possible", async () => {
      const p = await a.aller("neuf", "/profil/boutique");
      const plusTard = p.getByRole("button", { name: /^Plus tard/ });
      if (await plusTard.waitFor({ timeout: 2500 }).then(() => true, () => false)) await plusTard.click();
      const t = p.locator(".v6-tile");
      for (let i = 0; i < Math.min(6, await t.count()); i++) {
        await t.nth(i).click(); await attendre(100);
        const b = p.locator("#essayage").getByRole("button", { name: /^Acheter/ });
        if (await b.count() && await b.first().isEnabled()) {
          await b.first().click(); const c = p.getByRole("dialog").getByRole("button", { name: "Confirmer" });
          if (await c.isEnabled()) { await c.click(); await attendre(1000); }
          await p.keyboard.press("Escape");
        }
      }
      egal(await db.xpEvent.count({ where: { userId: id("neuf"), amount: { lt: 0 } } }), 0, "débits sans solde");
      verifier((await solde("neuf")) >= 0, "solde négatif");
    });
  } },

  { nom: "booster acheté", besoin: ["TCG_ENABLED"], async jouer(a) {
    await a.etape("acheter un booster avec exactement 150 XP", async () => {
      const avant = await boosters("cobalt"), p = await a.aller("cobalt", "/cartes");
      await p.getByRole("button", { name: /^Acheter/ }).first().click();
      const c = p.getByRole("dialog").getByRole("button", { name: /Acheter|Confirmer/ });
      if (await c.waitFor({ timeout: 3000 }).then(() => true, () => false)) await c.last().click();
      await jusqua(async () => (await boosters("cobalt")) === avant + 1, "booster reçu");
      egal(await solde("cobalt"), 0, "solde restant");
    });
    await a.etape("le deuxième achat est refusé", async () => {
      const p = await a.aller("cobalt", "/cartes"), b = p.getByRole("button", { name: /^Acheter/ }).first();
      if (await b.count() && await b.isEnabled()) {
        await b.click();
        const c = p.getByRole("dialog").getByRole("button", { name: /Acheter|Confirmer/ });
        if (await c.waitFor({ timeout: 2000 }).then(() => true, () => false) && await c.last().isEnabled()) await c.last().click();
        await attendre(1200);
      }
      egal([await solde("cobalt"), await boosters("cobalt")], [0, 1], "solde et boosters");
    });
  } },

  { nom: "album", besoin: ["TCG_ENABLED"], async jouer(a) {
    await a.etape("l'album compte les cartes possédées", async () => {
      const t = await texte(await a.aller("zephyr", "/cartes/album"));
      const uniques = await db.cardInventory.count({ where: { userId: id("zephyr"), quantity: { gt: 0 } } });
      verifier(/\d+ ?\/ ?\d+|\d+ sur \d+/.test(t), "aucun compteur de progression");
      return `${uniques} cartes différentes en base`;
    });
    await a.etape("filtrer les doublons", async () => {
      const p = await a.aller("zephyr", "/cartes/album");
      await p.getByRole("button", { name: /Mes doublons/ }).or(p.getByRole("link", { name: /Mes doublons/ })).first().click();
      await attendre(800);
      verifier((await texte(p)).includes("Creeper"), "aucun doublon affiché");
    });
    await a.etape("une carte jamais obtenue ne montre pas son image", async () => {
      const t = await texte(await a.aller("neuf", "/cartes/album"));
      verifier(!/\d+ exemplaires?/.test(t), "cartes affichées comme possédées");
    });
  } },

  { nom: "atelier", besoin: ["TCG_ENABLED", "TCG_USAGES_ENABLED"], async jouer(a) {
    const outil = async (nom) => { const p = await a.aller("zephyr", "/cartes/atelier"); await p.getByRole("button", { name: new RegExp(`^${nom}`) }).first().click(); return p; };
    await a.etape("fabriquer une carte commune", async () => {
      const avant = [await cartes("zephyr"), await fragments("zephyr", "COMMON")], p = await outil("Fabriquer");
      await p.getByRole("button", { name: /Fabriquer une carte Commune/ }).first().click();
      await p.getByRole("dialog").getByRole("button", { name: /^Fabriquer pour/ }).click();
      await jusqua(async () => (await cartes("zephyr")) === avant[0] + 1, "carte fabriquée");
      egal(await fragments("zephyr", "COMMON"), avant[1] - 10, "fragments communs");
    });
    await a.etape("recycler un doublon", async () => {
      const avant = [await quantite("zephyr", "r-carte-00"), await fragments("zephyr", "COMMON")], p = await outil("Recycler");
      await p.getByRole("button", { name: /Creeper n° 1 / }).first().click();
      await p.getByRole("dialog").getByRole("button", { name: /^Recycler/ }).click();
      await jusqua(async () => (await fragments("zephyr", "COMMON")) > avant[1], "fragments crédités");
      const q = await quantite("zephyr", "r-carte-00");
      verifier(q < avant[0] && q >= 1, `il reste ${q} exemplaire(s) sur ${avant[0]}`);
      return `${avant[0]} → ${q}`;
    });
    await a.etape("activer un boost d'XP", async () => {
      const total = await cartes("zephyr"), p = await outil("Boost");
      await p.locator('main button[aria-haspopup="dialog"]').first().click();
      await p.getByRole("dialog").getByRole("button", { name: "Activer le boost" }).click();
      await jusqua(async () => (await cartes("zephyr")) === total - 1, "doublon consommé");
      return (await messages(p)).slice(0, 80);
    });
  } },

  { nom: "échange à deux comptes", besoin: ["TCG_ENABLED", "CARD_TRADES_ENABLED", "POTES_FRIENDS_ENABLED", "V6_ENABLED", "NEW_DESIGN_ENABLED"], async jouer(a) {
    await a.etape("accepter une offre : les deux cartes changent de main", async () => {
      const lire = async () => [await quantite("zephyr", "r-carte-01"), await quantite("zephyr", "r-carte-03"), await quantite("slime", "r-carte-01"), await quantite("slime", "r-carte-03")];
      const v = await lire(), p = await a.aller("zephyr", "/cartes/echanges");
      await p.getByRole("button", { name: "Accepter", exact: true }).first().click();
      await p.getByRole("dialog").getByRole("button", { name: "Échanger" }).click();
      await jusqua(async () => (await db.cardTrade.findUnique({ where: { id: "r-offre" } })).status === "ACCEPTED", "offre acceptée");
      egal(await lire(), [v[0] - 1, v[1] + 1, v[2] + 1, v[3] - 1], "stocks");
    });
    let offre;
    await a.etape("proposer un échange à Mélodie", async () => {
      const p = await a.aller("zephyr", "/cartes/echanges");
      await p.getByRole("button", { name: "Proposer un échange à Mélodie" }).click();
      await p.getByRole("dialog").getByRole("button", { name: "Envoyer l’offre" }).click();
      offre = await jusqua(() => db.cardTrade.findFirst({ where: { initiatorId: id("zephyr"), partnerId: id("melodie"), status: "PENDING" } }), "offre en attente");
    });
    await a.etape("Mélodie refuse : aucun stock ne bouge", async () => {
      const total = [await cartes("zephyr"), await cartes("melodie")], p = await a.aller("melodie", "/cartes/echanges");
      await p.getByRole("button", { name: "Refuser", exact: true }).first().click();
      await p.getByRole("dialog").getByRole("button", { name: /Refuser/ }).click();
      await jusqua(async () => (await db.cardTrade.findUnique({ where: { id: offre.id } })).status !== "PENDING", "offre close");
      egal([await cartes("zephyr"), await cartes("melodie")], total, "cartes");
    });
    await a.etape("signaler l'échange avec Slime, l'administrateur le voit et le classe", async () => {
      const p = await a.aller("zephyr", "/cartes/echanges");
      await p.getByRole("button", { name: /^Signaler l’échange avec Slime/ }).first().click();
      await p.getByRole("dialog").getByRole("button", { name: "Envoyer" }).click();
      await jusqua(() => db.cardTradeReport.findFirst({ where: { reporterId: id("zephyr") } }), "signalement enregistré");
      const q = await a.aller("admin", "/admin/echanges");
      verifier((await texte(q)).includes("Slime"), "signalement absent côté administrateur");
      await q.getByRole("button", { name: "Classer" }).first().click();
      await jusqua(async () => { const r = await db.cardTradeReport.findFirst({ where: { reporterId: id("zephyr") } }); return r.closedAt; }, "signalement classé");
      egal(await db.sensitiveOperationLog.count() > 0, true, "trace au journal");
    });
    await a.etape("bloquer Mélodie : plus aucun échange possible", async () => {
      const p = await a.aller("zephyr", "/cartes/echanges");
      await p.getByRole("button", { name: "Bloquer Mélodie" }).first().click();
      await p.getByRole("dialog").getByRole("button", { name: /Bloquer/ }).click();
      await jusqua(() => db.userBlock.findFirst({ where: { blockerId: id("zephyr"), blockedId: id("melodie") } }), "blocage enregistré");
      const q = await a.aller("melodie", "/cartes/echanges");
      egal(await q.getByRole("button", { name: "Proposer un échange à Zéphyr" }).count(), 0, "Zéphyr encore proposé à Mélodie");
    });
  } },
];
