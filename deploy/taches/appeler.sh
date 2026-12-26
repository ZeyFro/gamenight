#!/usr/bin/env bash
# appeler.sh <tâche> : appelle UNE route planifiée de GameNight sur ce serveur (docs/TACHES_SERVEUR.md).
# Lancé par gamenight-tache@<tâche>.service. N'écrit jamais CRON_SECRET : lu dans app.env, passé à curl
# par son entrée standard (jamais en argument, donc invisible dans `ps` et dans le journal).
set -euo pipefail

FICHIER=${GN_ENV:-/opt/gn/app.env}
BASE=${GN_BASE_URL:-http://127.0.0.1:3000}
ATTENTE=${GN_ATTENTE:-300}
PAUSE=${GN_PAUSE:-10}
tache=${1:-}

methode=GET
case "$tache" in
  booster-sync|close-sessions|community-guild-sync|discord-thread-cleanup|faction-war|free-game-discord|game-rank-import|hosting-usage|\
  monthly-tasks|notification-executor|rank-roles-sync|refresh-discord-profiles|reminders|retention-cleanup|steam-library-full-sync|\
  steam-library-sync|team-applications|team-captain-handover|tournament-teams|tower-steam-autovalidate|tower-team-daily)
    chemin=/api/cron/$tache ;;
  game-news|steam-store) chemin=/api/backfill/$tache; methode=POST ;;
  *) echo "tâche inconnue : ${tache:-(aucune)}" >&2; exit 2 ;;
esac

# Valeur d'une ligne NOM=valeur de app.env (la dernière gagne). Le fichier n'est jamais exécuté.
valeur() {
  local v
  v=$(sed -n "s/^[[:space:]]*$1=//p" "$FICHIER" | tail -n 1)
  v=${v%$'\r'}
  case "$v" in
    \"*) v=${v#\"}; v=${v%%\"*} ;;
    \'*) v=${v#\'}; v=${v%%\'*} ;;
    *) v=${v%% #*}; v=${v%"${v##*[![:space:]]}"} ;;
  esac
  printf '%s' "$v"
}

[ -r "$FICHIER" ] || { echo "$tache : fichier de réglages illisible ($FICHIER)" >&2; exit 1; }
if [ "$(valeur TACHES_SERVEUR_ENABLED)" != true ]; then echo "$tache : tâches éteintes (TACHES_SERVEUR_ENABLED), rien appelé"; exit 0; fi
if [ "$(valeur READ_ONLY_MODE)" = true ]; then echo "$tache : lecture seule (READ_ONLY_MODE), rien appelé"; exit 0; fi
if [ "$(valeur GAMENIGHT_RUNTIME_MODE)" != primary ]; then echo "$tache : GAMENIGHT_RUNTIME_MODE n'est pas primary, rien appelé"; exit 0; fi

# Le secret ne doit jamais quitter la machine.
[[ $BASE =~ ^http://(127\.0\.0\.1|localhost)(:[0-9]+)?$ ]] || { echo "$tache : GN_BASE_URL doit rester local" >&2; exit 1; }
secret=$(valeur CRON_SECRET)
[ -n "$secret" ] || { echo "$tache : CRON_SECRET vide ou absent" >&2; exit 1; }
case "$secret" in *[\"\\]*) echo "$tache : CRON_SECRET contient un guillemet ou une barre oblique inverse" >&2; exit 1 ;; esac

# Après un redémarrage, le port de Docker répond avant l'application (connexion fermée, pas refusée). On attend donc que
# l'accueil réponde, sans secret et pendant une durée bornée ; la tâche n'est ensuite appelée qu'UNE fois.
limite=$((SECONDS + ATTENTE))
until curl -q -s --noproxy '*' -o /dev/null --connect-timeout 5 --max-time 10 "$BASE/"; do
  [ "$SECONDS" -lt "$limite" ] || { echo "$tache : ÉCHEC, l'application n'a pas répondu en $ATTENTE s, rien appelé" >&2; exit 1; }
  sleep "$PAUSE"
done

corps=$(mktemp); trap 'rm -f "$corps"' EXIT
debut=$SECONDS
code=0
http=$(printf 'header = "Authorization: Bearer %s"\n' "$secret" |
  curl -q -K - -sS --noproxy '*' -X "$methode" -o "$corps" -w '%{http_code}' --connect-timeout 5 --max-time 320 "$BASE$chemin") || code=$?
duree=$((SECONDS - debut))

resume=$(head -c 300 "$corps" | tr '\n' ' ')
resume=${resume//"$secret"/***}
case "$code:$http" in
  0:200) echo "$tache : 200 en ${duree} s $resume" ;;
  0:202) echo "$tache : 202 en ${duree} s (le travail continue dans l'application)" ;;
  *) echo "$tache : ÉCHEC (curl $code, HTTP $http) en ${duree} s $resume" >&2; exit 1 ;;
esac
