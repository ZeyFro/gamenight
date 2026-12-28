// Bouton Telegram de mise à jour (docs/MISE_A_JOUR_SERVEUR.md). Tourne dans un conteneur SANS accès à Docker ni au
// code exécuté en root : sa seule action possible est de créer le fichier de demande, que systemd surveille.
// « /maj » envoie un bouton à usage unique ; seul l'appui de la personne autorisée, dans la conversation des alertes,
// compte. Aucun autre texte n'est interprété et rien de ce que Telegram envoie n'est exécuté.
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";

const VALIDITE_MS = 10 * 60_000;
const env = process.env;
const jeton = env.TELEGRAM_BOT_TOKEN ?? "";
const salon = env.TELEGRAM_CHAT_ID ?? "";
const autorise = env.TELEGRAM_MAJ_UTILISATEUR ?? "";
const api = env.TELEGRAM_API_URL || "https://api.telegram.org";
const demande = env.GN_DEMANDE || "/demandes/mise-a-jour";

function refuser(message) {
  console.error(`maj-telegram : ${message}`);
  process.exit(1);
}
// Échec fermé : sans identifiant valide, rien n'écoute.
if (!/^\d+:[A-Za-z0-9_-]+$/.test(jeton)) refuser("TELEGRAM_BOT_TOKEN absent ou mal formé");
if (!/^-?\d+$/.test(salon)) refuser("TELEGRAM_CHAT_ID doit être un nombre");
if (!/^[1-9]\d*$/.test(autorise)) refuser("TELEGRAM_MAJ_UTILISATEUR doit être l'identifiant numérique de la personne autorisée");
if (!/^(https:\/\/api\.telegram\.org|http:\/\/127\.0\.0\.1:\d+)$/.test(api)) refuser("TELEGRAM_API_URL refusée");

async function telegram(methode, corps) {
  const reponse = await fetch(`${api}/bot${jeton}/${methode}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corps),
    signal: AbortSignal.timeout(60_000),
  });
  const json = await reponse.json();
  if (!json.ok) throw new Error(`${methode} : HTTP ${reponse.status}`);
  return json.result;
}

const permis = (de, conversation) => String(de?.id) === autorise && String(conversation?.id) === salon;

let bouton = null; // { donnee, expire } : un seul bouton valable à la fois, oublié au redémarrage

async function traiter({ message, callback_query: appui }) {
  if (message) {
    if (message.text !== "/maj") return;
    if (!permis(message.from, message.chat)) return void console.log("maj-telegram : demande refusée (expéditeur non autorisé)");
    bouton = { donnee: `maj:${randomBytes(12).toString("hex")}`, expire: Date.now() + VALIDITE_MS };
    await telegram("sendMessage", {
      chat_id: salon,
      text: "Mettre le serveur GameNight à jour depuis main ? Bouton valable 10 minutes.",
      reply_markup: { inline_keyboard: [[{ text: "Mettre à jour", callback_data: bouton.donnee }]] },
    });
  } else if (appui) {
    const repondre = (text) => telegram("answerCallbackQuery", { callback_query_id: appui.id, text });
    if (!permis(appui.from, appui.message?.chat)) {
      console.log("maj-telegram : appui refusé (expéditeur non autorisé)");
      return void (await repondre("Non autorisé."));
    }
    if (!bouton || appui.data !== bouton.donnee || Date.now() > bouton.expire) return void (await repondre("Bouton périmé : renvoie /maj."));
    bouton = null;
    try {
      await writeFile(demande, "", { flag: "wx" });
    } catch (erreur) {
      if (erreur.code !== "EEXIST") throw erreur;
      return void (await repondre("Une demande attend déjà."));
    }
    console.log("maj-telegram : mise à jour demandée");
    await repondre("Demande enregistrée.");
    await telegram("sendMessage", { chat_id: salon, text: "Mise à jour demandée. Le résultat arrivera ici." });
  }
}

let suivant = 0;
console.log("maj-telegram : à l'écoute");
for (;;) {
  try {
    const nouveautes = await telegram("getUpdates", { offset: suivant, timeout: 50, allowed_updates: ["message", "callback_query"] });
    for (const nouveaute of nouveautes) {
      // Avancé avant de traiter : une demande qui échoue n'est pas rejouée sans fin.
      suivant = nouveaute.update_id + 1;
      await traiter(nouveaute);
    }
  } catch (erreur) {
    // Nom ou code seulement : un message pourrait citer l'adresse, qui contient le jeton.
    console.error(`maj-telegram : erreur (${erreur.code ?? erreur.name}), nouvel essai`);
    await new Promise((ok) => setTimeout(ok, Number(env.GN_PAUSE_MS) || 10_000));
  }
}
