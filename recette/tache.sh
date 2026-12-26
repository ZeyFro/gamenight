#!/usr/bin/env bash
# recette/tache.sh reminders            appelle /api/cron/reminders avec le secret des tâches
# recette/tache.sh backfill/steam-store appelle /api/backfill/steam-store ; sans argument : liste des tâches
. "$(dirname "$0")/commun.sh"
if [ $# -eq 0 ]; then
  (cd "$GN_CODE/src/app/api" && find cron backfill -name route.ts | sed 's|^cron/||; s|/route.ts$||' | sort)
  exit 0
fi
CHEMIN=$1; shift
case $CHEMIN in backfill/*) ;; *) CHEMIN=cron/$CHEMIN ;; esac
REPONSE=$(mktemp); trap 'rm -f "$REPONSE"' EXIT
for METHODE in GET POST; do
  CODE=$(curl -sS -m 300 -o "$REPONSE" -w '%{http_code}' -X $METHODE -H 'Authorization: Bearer recette-cron' "$APPLI/api/$CHEMIN" "$@")
  [ "$CODE" = 405 ] || break
done
echo "$METHODE /api/$CHEMIN → $CODE"
cat "$REPONSE"; echo
[ "$CODE" -lt 400 ]
