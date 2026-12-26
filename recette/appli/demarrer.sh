#!/usr/bin/env bash
# Dans le conteneur `appli` : migrations, puis `next start`. `demarrer.sh migrer` et `demarrer.sh semer` s'arrêtent avant.
set -euo pipefail
cd /app
DISCORD_APP_PUBLIC_KEY=$(cat /secrets/discord.pub)
WEB_PUSH_VAPID_PUBLIC_KEY=$(cat /secrets/vapid.pub)
WEB_PUSH_VAPID_PRIVATE_KEY=$(cat /secrets/vapid.cle)
export DISCORD_APP_PUBLIC_KEY WEB_PUSH_VAPID_PUBLIC_KEY WEB_PUSH_VAPID_PRIVATE_KEY

# Mêmes adresses que sur la machine hôte (127.0.0.1:55600 et :3490) : utile au semeur, et au code d'avant
# `DATABASE_DRIVER=native`, qui n'accepte une base ordinaire que sur 127.0.0.1.
env -u LD_PRELOAD node /recette/relais.mjs "127.0.0.1:55600>base:5432" "127.0.0.1:3490>faux:3490" &
LOCALE=postgresql://recette:recette@127.0.0.1:55600/gamenight_recette

node node_modules/prisma/build/index.js migrate deploy
[ "${1:-}" = migrer ] && exit 0
if [ "${1:-}" = semer ]; then
  DATABASE_URL=$LOCALE TEST_DATABASE_URL=$LOCALE FAUX_URL=http://127.0.0.1:3490 exec node recette/donnees/semer.mjs
fi

if ! grep -q DATABASE_DRIVER src/lib/prisma.ts; then
  echo "Code sans DATABASE_DRIVER : base ordinaire ouverte par la dérogation RECETTE_E2E."
  export RECETTE_E2E=true TEST_DATABASE_URL=$LOCALE
fi
exec node node_modules/next/dist/bin/next start -H 0.0.0.0 -p 3000
