#!/usr/bin/env node
// Fausse interaction Discord signée, envoyée à l'application par le faux Discord (qui seul détient la clé de test).
//   node recette/faux/interaction.mjs commande profil [--membre 200000000000000002] [--option nom=valeur …]
//   node recette/faux/interaction.mjs commande "soiree creer" --option jeu=Valheim       (sous-commande)
//   node recette/faux/interaction.mjs bouton gn:notifs:tout --message 123… --salon 900000000000000201
//   node recette/faux/interaction.mjs modale gn:xxx --option champ=texte     |  saisie role --option jeu=Val
//   Pièges : --mauvaise-signature   --age 600 (corps trop ancien)   --mp (hors serveur)   --permissions 8
// Aussi importable : import { commande, bouton, modale, envoyer } from "./recette/faux/interaction.mjs"
import { pathToFileURL } from "node:url";

const SERVEUR = "900000000000000001", SALON = "900000000000000208", MEMBRE = "200000000000000001";

export async function envoyer(interaction, options = {}, faux = process.env.FAUX_URL ?? "http://127.0.0.1:3490") {
  const reponse = await fetch(`${faux}/__interaction`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...interaction, _: options }) });
  if (!reponse.ok) throw new Error(`Faux Discord : ${reponse.status} ${await reponse.text()}`);
  return reponse.json();
}
export function contexte({ membre = MEMBRE, serveur = SERVEUR, salon = SALON, permissions = "0", mp = false } = {}) {
  const user = { id: membre, username: `membre-${membre.slice(-2)}` };
  return mp ? { channel_id: salon, user } : { guild_id: serveur, channel_id: salon, member: { user, roles: [], permissions } };
}
const valeur = (v) => (v === "true" ? { type: 5, value: true } : v === "false" ? { type: 5, value: false } : /^-?\d{1,9}$/.test(v) ? { type: 4, value: Number(v) } : { type: 3, value: v });
const optionsDe = (o = {}) => Object.entries(o).map(([name, v]) => (typeof v === "string" ? { name, ...valeur(v) } : { name, ...v }));
/** "soiree creer" → sous-commande ; "projet groupe creer" → groupe de sous-commandes. */
const arbre = (noms, options) => (noms.length === 0 ? options : [{ name: noms[0], type: noms.length === 1 ? 1 : 2, options: arbre(noms.slice(1), options) }]);
export const commande = (nom, options, ctx, type = 2) => {
  const [name, ...sous] = nom.split(" ");
  return { type, ...contexte(ctx), data: { id: "900000000000000600", type: 1, name, options: arbre(sous, optionsDe(options)) } };
};
export const bouton = (custom_id, ctx = {}, values) => ({ type: 3, ...contexte(ctx), message: { id: ctx.message ?? "900000000000000700", channel_id: ctx.salon ?? SALON }, data: { custom_id, component_type: values ? 3 : 2, ...(values ? { values } : {}) } });
export const modale = (custom_id, champs = {}, ctx) => ({ type: 5, ...contexte(ctx), data: { custom_id, components: Object.entries(champs).map(([id, value]) => ({ type: 1, components: [{ type: 4, custom_id: id, value }] })) } });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [genre, ...suite] = process.argv.slice(2);
  const nom = suite[0]?.startsWith("--") ? undefined : suite.shift(), reste = suite;
  const ctx = {}, options = {}, envoi = {}, valeurs = [];
  for (let i = 0; i < reste.length; i++) {
    const cle = reste[i];
    if (cle === "--mp") ctx.mp = true;
    else if (cle === "--mauvaise-signature") envoi.mauvaiseSignature = true;
    else if (cle === "--age") envoi.ageSecondes = Number(reste[++i]);
    else if (cle === "--valeur") valeurs.push(reste[++i]);
    else if (cle === "--option") { const [k, ...v] = reste[++i].split("="); options[k] = v.join("="); }
    else if (/^--(membre|serveur|salon|message|permissions)$/.test(cle)) ctx[cle.slice(2)] = reste[++i];
    else throw new Error(`Option inconnue : ${cle}`);
  }
  const fabrique = { ping: () => ({ type: 1 }), commande: () => commande(nom, options, ctx), saisie: () => commande(nom, options, ctx, 4), bouton: () => bouton(nom, ctx, valeurs.length ? valeurs : undefined), modale: () => modale(nom, options, ctx) }[genre];
  if (!fabrique || (genre !== "ping" && !nom)) {
    console.error("Usage : interaction.mjs ping | commande <nom> | saisie <nom> | bouton <custom_id> | modale <custom_id>  (exemples en tête du fichier)");
    process.exit(1);
  }
  const resultat = await envoyer(fabrique(), envoi);
  console.log(JSON.stringify(resultat, null, 2));
  process.exitCode = resultat.statut < 400 ? 0 : 1;
}
