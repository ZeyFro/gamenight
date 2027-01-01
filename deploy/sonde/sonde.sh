#!/usr/bin/env bash
# Sonde du serveur maison (H05), indépendante de l'application : bash et curl seulement.
# Contrôle le site, le disque et les tâches en échec, et prévient par Telegram.
#   sonde.sh          un passage (lancé par gamenight-sonde.timer)
#   sonde.sh essai    envoie un message d'essai
#   sonde.sh message "texte"   envoie ce texte (utilisé par la mise à jour)
# Jeton et destinataire : /opt/gn/sonde.env. Rien de secret n'est écrit ni passé en argument.
set -euo pipefail

SONDE=${GN_SONDE_ENV:-/opt/gn/sonde.env}
APP=${GN_ENV:-/opt/gn/app.env}
ETAT=${GN_SONDE_ETAT:-/var/lib/gamenight-sonde}/etat
DISQUE=${GN_DISQUE:-/}
SYSTEMCTL=${GN_SYSTEMCTL:-systemctl}

valeur() { # fichier nom ; fichier absent = valeur vide
  local v
  [ -r "$1" ] || return 0
  v=$(sed -n "s/^[[:space:]]*$2=//p" "$1" | tail -n 1)
  v=${v%$'\r'}
  case "$v" in
    \"*) v=${v#\"}; v=${v%%\"*} ;;
    \'*) v=${v#\'}; v=${v%%\'*} ;;
    *) v=${v%% #*}; v=${v%"${v##*[![:space:]]}"} ;;
  esac
  printf '%s' "$v"
}
reglage() { local v; v=$(valeur "$SONDE" "$1"); printf '%s' "${v:-$2}"; }

[ -r "$SONDE" ] || { echo "sonde : $SONDE illisible" >&2; exit 1; }
jeton=$(valeur "$SONDE" TELEGRAM_BOT_TOKEN)
salon=$(valeur "$SONDE" TELEGRAM_CHAT_ID)
api=$(reglage TELEGRAM_API_URL https://api.telegram.org)
url=$(reglage SONDE_URL http://127.0.0.1:3000)
seuil=$(reglage SONDE_ECHECS 2)
rappel=$(($(reglage SONDE_RAPPEL_HEURES 6) * 3600))
disque_max=$(reglage SONDE_DISQUE_MAX 85)
[[ $jeton =~ ^[0-9]+:[A-Za-z0-9_-]+$ ]] || { echo "sonde : TELEGRAM_BOT_TOKEN absent ou mal formé" >&2; exit 1; }
[[ $salon =~ ^-?[0-9]+$ ]] || { echo "sonde : TELEGRAM_CHAT_ID doit être un nombre" >&2; exit 1; }
[[ $api =~ ^(https://api\.telegram\.org|http://127\.0\.0\.1:[0-9]+)$ ]] || { echo "sonde : TELEGRAM_API_URL refusée" >&2; exit 1; }

envoyer() { # texte (guillemets et barres inverses retirés)
  local t=${1//[\"\\]/} code
  t=${t//$'\n'/\\n}
  code=$(printf 'url = "%s/bot%s/sendMessage"\ndata = "chat_id=%s"\ndata-urlencode = "text=%s"\n' "$api" "$jeton" "$salon" "$t" |
    curl -q -K - -sS -o /dev/null -w '%{http_code}' --connect-timeout 10 --max-time 20 2>/dev/null) || return 1
  [ "$code" = 200 ]
}

if [ "${1:-}" = message ]; then
  envoyer "${2:?texte manquant}"
  exit
fi

if [ "${1:-}" = essai ]; then
  if envoyer "GameNight : message d'essai de la sonde du serveur."; then echo "Message envoyé."; exit 0; fi
  echo "Échec de l'envoi : vérifie le jeton, le destinataire et la connexion." >&2; exit 1
fi

# Battement vers un service extérieur (facultatif) : c'est son silence qui alerte, courant coupé ou internet perdu compris.
# L'adresse est secrète : elle passe par l'entrée de curl, jamais en argument. Un échec n'arrête pas la sonde.
ping=$(valeur "$SONDE" SONDE_PING_URL)
if [ -n "$ping" ]; then
  if [[ $ping =~ ^(https://|http://127\.0\.0\.1:[0-9]+/)[A-Za-z0-9._/-]+$ ]]; then
    printf 'url = "%s"\n' "$ping" | curl -q -K - -fsS -o /dev/null --connect-timeout 5 --max-time 10 2>/dev/null ||
      echo "sonde : battement extérieur non envoyé" >&2
  else
    echo "sonde : SONDE_PING_URL refusée" >&2
  fi
fi

code_http() { curl -q -sS -o /dev/null -w '%{http_code}' --noproxy '*' --connect-timeout 5 --max-time 15 "$@" 2>/dev/null || true; }

problemes=()
secret=$(valeur "$APP" HEALTH_CHECK_SECRET)
# En essai isolé, /api/health répond 503 exprès : on vérifie seulement que la page d'accueil répond.
if [ -n "$secret" ] && [ "$(valeur "$APP" GAMENIGHT_RUNTIME_MODE)" = primary ]; then
  [[ $url =~ ^http://(127\.0\.0\.1|localhost)(:[0-9]+)?$ ]] || { echo "sonde : SONDE_URL doit rester locale" >&2; exit 1; }
  http=$(printf 'header = "Authorization: Bearer %s"\n' "${secret//[\"\\]/}" | code_http -K - "$url/api/health")
  [ "$http" = 200 ] || problemes+=("le site ou sa base ne répond pas (santé : HTTP $http)")
else
  http=$(code_http "$url/")
  [[ $http =~ ^[234] ]] || problemes+=("le site ne répond pas (HTTP $http)")
fi
occupe=$(df -P "$DISQUE" | awk 'NR == 2 { sub("%", "", $5); print $5 }')
[ "$occupe" -lt "$disque_max" ] || problemes+=("disque rempli à $occupe %")
if command -v "$SYSTEMCTL" >/dev/null; then
  if unites=$("$SYSTEMCTL" list-units --state=failed --plain --no-legend 'gamenight-tache@*' 'gamenight-sauvegarde.service' 'gamenight-copie-secours.service'); then
    taches=$(awk '{ print $1 }' <<<"$unites" | sed -E 's/^gamenight-tache@//; s/\.service$//' | tr '\n' ' ')
    [ -z "${taches// /}" ] || problemes+=("tâches en échec : ${taches% }")
  else
    problemes+=("état des tâches planifiées illisible")
  fi
fi

# Nom court et stable de chaque problème : un chiffre qui bouge (disque, code HTTP) n'en fait pas un nouveau.
cles=" "
for p in "${problemes[@]}"; do
  case "$p" in
    "le site"*) cles+="site " ;;
    disque*) cles+="disque " ;;
    "tâches en échec : "*) for t in ${p#*: }; do cles+="tache:$t "; done ;;
    *) cles+="taches-illisibles " ;;
  esac
done

# État gardé entre deux passages : alerte = 1 si une panne a été annoncée ; puis les problèmes déjà annoncés et ceux
# du passage précédent.
alerte=0 echecs=0 succes=0 envoye=0 dits= avant=
mkdir -p "$(dirname "$ETAT")"
[ -r "$ETAT" ] && { read -r alerte echecs succes envoye; IFS= read -r dits; IFS= read -r avant; } < "$ETAT" || true
# Un problème absent depuis deux passages est oublié : s'il revient, il sera annoncé de nouveau.
garder=" "
for c in $dits; do [[ "$cles $avant " != *" $c "* ]] || garder+="$c "; done
dits=$garder
# Nouveau = jamais annoncé, et vu assez de fois de suite.
nouveau=0
for c in $cles; do
  [[ $dits == *" $c "* ]] || { [ "$seuil" -gt 1 ] && [[ " $avant " != *" $c "* ]]; } || nouveau=1
done
maintenant=${GN_MAINTENANT:-$(date +%s)}

if [ "${#problemes[@]}" -gt 0 ]; then
  echecs=$((echecs + 1)) succes=0
  printf 'sonde : problème (%s)\n' "${problemes[@]}"
  if [ "$echecs" -ge "$seuil" ] && { [ "$alerte" = 0 ] || [ "$nouveau" = 1 ] || [ $((maintenant - envoye)) -ge "$rappel" ]; }; then
    titre="GameNight : problème sur le serveur"
    [ "$alerte" = 0 ] || titre="GameNight : le problème continue"
    [ "$alerte" = 0 ] || [ "$nouveau" = 0 ] || titre="GameNight : nouveau problème sur le serveur"
    if envoyer "$titre$(printf '\n- %s' "${problemes[@]}")"; then alerte=1 envoye=$maintenant dits=$cles; else echo "sonde : envoi Telegram impossible, nouvel essai au prochain passage" >&2; fi
  fi
else
  echecs=0 succes=$((succes + 1))
  echo "sonde : tout va bien"
  if [ "$alerte" = 1 ] && [ "$succes" -ge "$seuil" ]; then
    if envoyer "GameNight : retour à la normale."; then alerte=0; else echo "sonde : envoi Telegram impossible, nouvel essai au prochain passage" >&2; fi
  fi
fi
printf '%s\n%s\n%s\n' "$alerte $echecs $succes $envoye" "$dits" "$cles" > "$ETAT"
