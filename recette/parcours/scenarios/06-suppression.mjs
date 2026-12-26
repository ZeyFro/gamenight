import { db, egal, id, jusqua, messages, texte, verifier } from "../commun.mjs";
import { ouvertes } from "../pages.mjs";

export default [
  { nom: "suppression de compte", besoin: ["ACCOUNT_DELETION_ENABLED"], async jouer(a) {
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
    await a.etape("les pages des autres tiennent sans lui", async () => { for (const adresse of ouvertes(["/", "/classement", "/equipes", "/factions", "/sessions/r-candidature", "/mini-jeux/duel", "/tournois/r-tournoi-fini"])) await a.aller("zephyr", adresse, { statut: adresse.includes("candidature") ? null : 200 }); });
    await a.etape("sa famille a un responsable encore présent", async () => {
      const t = await texte(await a.aller("nox", "/equipes"));
      verifier(!/Responsable : Ancien membre/.test(t), "la famille reste au nom de « Ancien membre »");
    });
  } },
];
