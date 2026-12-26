#!/usr/bin/env bash
# recette/essai.sh : vérifie l'environnement lui-même (étanchéité, faux services, signature, temps simulé).
# Ne juge pas l'application. À lancer sur une recette démarrée ; l'heure simulée est remise comme avant.
. "$(dirname "$0")/commun.sh"
en_marche appli || arret "La recette n'est pas démarrée : lance recette/lancer.sh"
RATES=0
verdict() { if [ "$1" = "$2" ]; then echo "✓ $3"; else echo "✗ $3 : attendu « $2 », obtenu « $1 »"; RATES=$((RATES + 1)); fi; }
dans_appli() { dc exec -T appli node --input-type=module -e "$1"; }

dire "Étanchéité (depuis le conteneur de l'application)"
verdict "$(dans_appli '
  import net from "node:net";
  const essais = await Promise.all([
    ...["https://example.com", "https://github.com", "https://api.vercel.com", "https://registry.npmjs.org"].map((u) => fetch(u, { signal: AbortSignal.timeout(8000) }).then(() => "SORTI " + u, () => "")),
    ...[["1.1.1.1", 443], ["8.8.8.8", 53]].map(([h, p]) => new Promise((ok) => { const s = net.connect(p, h); s.setTimeout(5000, () => { s.destroy(); ok(""); }); s.on("connect", () => ok("SORTI " + h)).on("error", () => ok("")); })),
  ]);
  console.log(essais.filter(Boolean).join(", ") || "aucune sortie");')" "aucune sortie" "aucun hôte réel joignable, ni par nom ni par adresse"
IP_FAUX=$(dc exec -T faux hostname -i | tr ' ' '\n' | head -n 1)
verdict "$(dans_appli '
  import { lookup } from "node:dns/promises";
  import { readFileSync } from "node:fs";
  const mauvais = [];
  for (const h of readFileSync("/secrets/hotes", "utf8").trim().split(/\s+/)) {
    const ip = await lookup(h).then((r) => r.address, () => "introuvable");
    const tls = await fetch("https://" + h + "/__essai").then(() => "", (e) => String(e.cause?.code ?? e.message));
    if (ip !== "'"$IP_FAUX"'" || tls) mauvais.push(h + " " + ip + " " + tls);
  }
  console.log(mauvais.join(", ") || "tous");')" tous "chaque nom imité mène au faux service, certificat accepté sans réglage"

dire "Interactions Discord signées"
inter() { FAUX_URL=$FAUX node "$RECETTE/faux/interaction.mjs" "$@" 2>/dev/null | sed -n 's/^  "statut": \([0-9]*\).*/\1/p'; }
verdict "$(inter ping)" 200 "signature valable acceptée"
verdict "$(inter ping --mauvaise-signature || true)" 401 "mauvaise signature refusée"
verdict "$(inter ping --age 600 || true)" 401 "corps de plus de 5 minutes refusé"

dire "Pannes déclenchables"
curl -fsS -X DELETE "$FAUX/__pannes" >/dev/null
for statut in 403 404 429 500; do
  curl -fsS -X POST "$FAUX/__pannes" -d "{\"hote\":\"discord.com\",\"chemin\":\"users/@me\",\"statut\":$statut}" >/dev/null
  verdict "$(dans_appli 'const f = () => fetch("https://discord.com/api/v10/users/@me", { headers: { authorization: "Bot recette-bot" } }); const a = await f(), b = await f(); console.log(a.status, b.status);')" "$statut 200" "panne $statut une fois, puis retour normal"
done

dire "Temps simulé"
AVANT=$(dc exec -T faux env -u LD_PRELOAD node -e 'console.log(String(require("fs").readFileSync("/temps/decalage").readBigInt64LE(0)))')
remettre() { dc exec -T faux env -u LD_PRELOAD node -e 'const fs=require("fs"),b=Buffer.alloc(8);b.writeBigInt64LE(BigInt(process.argv[1]));const f=fs.openSync("/temps/decalage","r+");fs.writeSync(f,b,0,8,0)' "$AVANT"; }
trap remettre EXIT
horloges() {
  dans_appli '
    import { PrismaClient } from "@prisma/client";
    const p = new PrismaClient();
    // Écriture réelle avec @default(now()) (moteur Prisma), relue puis retirée.
    const cle = "essai-" + process.pid;
    const ligne = await p.creationIntent.create({ data: { actorId: cle, kind: cle, key: cle, resourceId: cle } });
    await p.creationIntent.delete({ where: { id: ligne.id } });
    const [{ n }] = await p.$queryRaw`select now() as n`;
    await p.$disconnect();
    const faux = new Date((await (await fetch("http://faux:3490/__sante")).json()).date);
    const paris = (d) => d.toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).slice(0, 16);
    const ici = new Date(), dates = [ici, ligne.createdAt, n, faux];
    const ecart = Math.max(...dates.map((d) => Math.abs(d - ici)));
    console.log(ecart < 5000 ? paris(ligne.createdAt) : "DÉSACCORD " + dates.map((d) => d.toISOString()).join(" "));'
}
"$RECETTE/temps.sh" "2027-01-01 00:05" >/dev/null
verdict "$(horloges)" "2027-01-01 00:05" "Node, Prisma, PostgreSQL et le faux Discord sont au 1er janvier 2027, 0 h 05"
"$RECETTE/temps.sh" +1j >/dev/null
verdict "$(horloges)" "2027-01-02 00:05" "+1j avance d'un jour"
"$RECETTE/temps.sh" "2027-07-14 21:00" >/dev/null
verdict "$(horloges)" "2027-07-14 21:00" "heure d'été respectée"
"$RECETTE/temps.sh" "2026-03-01 12:00" >/dev/null
verdict "$(horloges)" "2026-03-01 12:00" "retour en arrière (certificats toujours valables)"
"$RECETTE/temps.sh" "2027-01-01 00:05" >/dev/null
verdict "$(curl -sSI "$APPLI/" | tr -d '\r' | sed -n 's/^[Dd]ate: //p' | cut -c1-22)" "Thu, 31 Dec 2026 23:05" "le serveur Next déjà lancé a changé d'heure sans redémarrer"
"$RECETTE/temps.sh" reel >/dev/null
verdict "$(dans_appli "console.log(Math.abs(Date.now() / 1000 - $(date +%s)) < 5)")" true "retour à l'heure réelle"

dire "$([ $RATES -eq 0 ] && echo 'Environnement conforme.' || echo "$RATES contrôle(s) en échec.")"
[ $RATES -eq 0 ]
