#!/usr/bin/env bash
# Dans le conteneur `appli` : migrations, puis `next start`. `demarrer.sh migrer` et `demarrer.sh semer` s'arrêtent avant.
set -euo pipefail
case "${1:-}" in "" | migrer | semer) ;; *) echo "Argument inconnu : $1" >&2; exit 2 ;; esac
cd /app
DISCORD_APP_PUBLIC_KEY=$(cat /secrets/discord.pub)
WEB_PUSH_VAPID_PUBLIC_KEY=$(cat /secrets/vapid.pub)
WEB_PUSH_VAPID_PRIVATE_KEY=$(cat /secrets/vapid.cle)
# Clé de chiffrement des jetons : base64 d'une phrase de 32 octets, fabriquée ici plutôt qu'écrite (gitleaks).
DISCORD_TOKEN_ENCRYPTION_KEY=$(printf 'recette%.0s' 1 2 3 4 5 | head -c 32 | base64)
export DISCORD_TOKEN_ENCRYPTION_KEY DISCORD_APP_PUBLIC_KEY WEB_PUSH_VAPID_PUBLIC_KEY WEB_PUSH_VAPID_PRIVATE_KEY

# Mêmes adresses que sur la machine hôte (127.0.0.1:55600 et :3490) : utile au semeur, et au code d'avant
# `DATABASE_DRIVER=native`, qui n'accepte une base ordinaire que sur 127.0.0.1.
env -u LD_PRELOAD node /recette/relais.mjs "127.0.0.1:55600>base:5432" "127.0.0.1:3490>faux:3490" &
LOCALE=postgresql://recette:recette@127.0.0.1:55600/gamenight_recette

if ! node node_modules/prisma/build/index.js migrate deploy > /tmp/migrations.log 2>&1; then cat /tmp/migrations.log; exit 1; fi
grep -v "^$" /tmp/migrations.log | tail -n 1
[ "${1:-}" = migrer ] && exit 0
if [ "${1:-}" = semer ]; then
  DATABASE_URL=$LOCALE TEST_DATABASE_URL=$LOCALE FAUX_URL=http://127.0.0.1:3490 exec node recette/donnees/semer.mjs
fi

if ! grep -q DATABASE_DRIVER src/lib/prisma.ts; then
  echo "Code sans DATABASE_DRIVER : base ordinaire ouverte par la dérogation RECETTE_E2E."
  export RECETTE_E2E=true TEST_DATABASE_URL=$LOCALE
fi
# Sans -H : Next écoute partout et construit ses adresses avec « localhost ». Le port est celui de la machine hôte, pour
# que les adresses fabriquées par une route (retour de Steam, calendrier) soient ouvrables dans le navigateur.
exec node node_modules/next/dist/bin/next start -p "$PORT"
