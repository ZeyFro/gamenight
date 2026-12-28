#!/usr/bin/env bash
# Met le serveur maison à jour depuis main (en root) : code, sauvegarde, construction, migrations, redémarrage, santé.
# docs/MISE_A_JOUR_SERVEUR.md. Sans argument. À la main : sudo bash /usr/local/lib/gamenight/maj.sh
# En cas d'échec, l'application précédente est gardée ou remise. Une migration appliquée n'est JAMAIS annulée et la
# base n'est jamais restaurée automatiquement.
set -euo pipefail

valeur() { # fichier nom ; même lecture que sonde.sh, le fichier n'est jamais exécuté
  local v
  v=$(sed -n "s/^[[:space:]]*$2=//p" "$1" | tail -n 1)
  v=${v%$'\r'}
  case "$v" in
    \"*) v=${v#\"}; v=${v%%\"*} ;;
    \'*) v=${v#\'}; v=${v%%\'*} ;;
    *) v=${v%% #*}; v=${v%"${v##*[![:space:]]}"} ;;
  esac
  printf '%s' "$v"
}

# L'alerte Telegram est celle de la sonde. Un envoi raté ne change pas le sort de la mise à jour.
prevenir() {
  echo "$1"
  GN_SONDE_ENV=$GN/sonde.env bash "$SONDE" message "$1" || echo "maj : alerte Telegram non envoyée" >&2
}

docker_() { "${GN_DOCKER:-docker}" "$@"; }
compose() { docker_ compose -f "$DEPOT/deploy/compose.yaml" "$@"; }
code_http() { curl -q -sS -o /dev/null -w '%{http_code}' --noproxy '*' --connect-timeout 5 --max-time 15 "$@" 2>/dev/null || true; }

# Deux réponses bonnes de suite, sinon une application qui redémarre en boucle passerait.
sante() {
  local base="http://127.0.0.1:${GN_PORT:-3000}" limite=$((SECONDS + ${GN_ATTENTE:-180})) bons=0 bon
  while :; do
    bon=oui
    # En essai isolé, /api/health répond 503 exprès : seule la page d'accueil est demandée.
    if [ "$MODE" = primary ]; then
      # Le secret passe par l'entrée de curl : jamais en argument, jamais affiché.
      [ "$(printf 'header = "Authorization: Bearer %s"\n' "${SECRET//[\"\\]/}" | code_http -K - "$base/api/health")" = 200 ] || bon=non
    fi
    [[ $(code_http "$base/") =~ ^[234] ]] || bon=non
    if [ "$bon" = oui ]; then
      bons=$((bons + 1))
      [ "$bons" -lt 2 ] || return 0
    else
      bons=0
      [ "$SECONDS" -lt "$limite" ] || return 1
    fi
    sleep "${GN_PAUSE:-5}"
  done
}

echec() { RAISON=$1; exit 1; }

# Appelée à toute sortie, erreur inattendue et arrêt demandé compris. PHASE dit ce qu'il faut défaire.
fin() {
  local code=$? suite="" retour=oui
  set +e
  trap '' INT TERM HUP
  case "$PHASE" in
    fini) exit "$code" ;;
    preparation) prevenir "GameNight : ÉCHEC de la mise à jour ($RAISON). Rien n'a changé."; exit "$code" ;;
  esac
  git -C "$DEPOT" reset --quiet --keep "$ANCIEN" || retour=non
  docker_ tag gamenight-app:precedente gamenight-app:local || retour=non
  if [ "$PHASE" = bascule ]; then
    compose up -d --no-deps --force-recreate app || retour=non
  fi
  [ "$PHASE" != migration ] || suite="
Migration en échec : rien n'est annulé automatiquement. Une migration inachevée empêche l'application de REDÉMARRER : ne redémarre ni le conteneur ni le serveur, voir docs/MISE_A_JOUR_SERVEUR.md."
  [ "$PHASE" != bascule ] || [ "$MIGRATIONS" = 0 ] || suite="
Les $MIGRATIONS migration(s) restent appliquées (jamais annulées). Sauvegarde d'avant : $SAUVEGARDE"
  if [ "$retour" = oui ] && sante; then
    prevenir "GameNight : ÉCHEC de la mise à jour ($RAISON). La version précédente (${ANCIEN:0:9}) est en service.$suite"
  else
    prevenir "GameNight : ÉCHEC de la mise à jour ($RAISON) ET la version précédente ne répond pas correctement. LE SITE EST PEUT-ÊTRE EN PANNE : voir docs/MISE_A_JOUR_SERVEUR.md.$suite"
  fi
  exit "$code"
}

# Tout est dans des fonctions lues avant d'agir : la mise à jour peut remplacer ce fichier sans le perturber.
main() {
  [ "$#" = 0 ] || { echo "usage : maj.sh (sans argument)" >&2; exit 2; }
  export GN_DIR=${GN_DIR:-/opt/gn} GIT_TERMINAL_PROMPT=0
  GN=$GN_DIR DEPOT=$GN_DIR/depot
  local ici
  ici=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
  # Installé, sonde.sh est à côté ; dans le dépôt, dans ../sonde.
  SONDE=$ici/sonde.sh
  [ -r "$SONDE" ] || SONDE=$ici/../sonde/sonde.sh

  exec 9>"$GN/maj.lock"
  flock -n 9 || { prevenir "GameNight : une mise à jour est déjà en cours, cette demande est ignorée."; exit 3; }

  PHASE=preparation RAISON="erreur inattendue" ANCIEN="" MIGRATIONS=0 SAUVEGARDE=""
  trap fin EXIT
  trap 'RAISON="arrêt demandé"; exit 130' INT TERM HUP

  [ "$(git -C "$DEPOT" rev-parse --abbrev-ref HEAD)" = main ] || echec "le code du serveur n'est pas sur la branche main"
  [ -z "$(git -C "$DEPOT" status --porcelain --untracked-files=no)" ] || echec "des fichiers du code ont été modifiés à la main"
  git -C "$DEPOT" fetch --quiet origin main || echec "GitHub injoignable ou clé de déploiement refusée"
  ANCIEN=$(git -C "$DEPOT" rev-parse HEAD)
  local cible version=""
  cible=$(git -C "$DEPOT" rev-parse FETCH_HEAD)
  git -C "$DEPOT" merge-base --is-ancestor "$ANCIEN" "$cible" || echec "le code du serveur ne précède pas main"
  [ ! -r "$GN/version-en-service" ] || read -r version < "$GN/version-en-service"
  if [ "$ANCIEN" = "$cible" ] && [ "$version" = "$cible" ]; then
    PHASE=fini
    prevenir "GameNight : déjà à jour (${cible:0:9}), rien à faire."
    exit 0
  fi

  [ -r "$GN/app.env" ] || echec "app.env illisible"
  MODE=$(valeur "$GN/app.env" GAMENIGHT_RUNTIME_MODE)
  SECRET=$(valeur "$GN/app.env" HEALTH_CHECK_SECRET)
  [ "$MODE" != primary ] || [ -n "$SECRET" ] || echec "HEALTH_CHECK_SECRET manque : la santé ne pourrait pas être vérifiée"

  # L'image de retour est celle du conteneur EN MARCHE, pas celle de l'étiquette « local » (qu'une construction a pu déplacer).
  local conteneur image
  conteneur=$(compose ps -q app) || echec "Docker ne répond pas"
  [ -n "$conteneur" ] || echec "l'application ne tourne pas : sans version en marche, pas de retour possible"
  [ -n "$(compose ps -q db)" ] || echec "la base ne tourne pas"
  image=$(docker_ inspect --format '{{.Image}}' "$conteneur") || echec "image en service introuvable"

  local sortie
  sortie=$(compose run --rm -T --no-deps outils /outils/sauvegarde.sh) || echec "la sauvegarde de la base a échoué"
  echo "$sortie"
  SAUVEGARDE=$(sed -n 's/^Sauvegarde OK : //p' <<<"$sortie")
  [ -n "$SAUVEGARDE" ] || echec "la sauvegarde n'a pas été confirmée"
  docker_ tag "$image" gamenight-app:precedente || echec "la version en service n'a pas pu être mise de côté"

  PHASE=code
  git -C "$DEPOT" merge --ff-only --quiet "$cible" || echec "le code n'a pas pu être mis à jour"
  compose build app || echec "la construction a échoué"
  PHASE=migration
  sortie=$(compose run --rm -T --no-deps app npx prisma migrate deploy) || { echo "$sortie"; echec "les migrations ont échoué"; }
  echo "$sortie"
  # Compté dans la réponse de Prisma : le code du serveur a pu être avancé à la main sans que la base le soit.
  MIGRATIONS=$(grep -c 'Applying migration' <<<"$sortie") || MIGRATIONS=0
  PHASE=bascule
  compose up -d --no-deps app || echec "le redémarrage a échoué"
  sante || echec "la nouvelle version ne répond pas correctement"
  PHASE=fini

  echo "$cible" > "$GN/version-en-service"
  local note=""
  if [ "$MIGRATIONS" != 0 ]; then
    # Sans cet état, copie-secours recopie dès son prochain passage : le secours reçoit le nouveau schéma sans attendre 12 h.
    rm -f "$GN/sauvegardes/secours-etat"
    note="
$MIGRATIONS migration(s) appliquée(s)."
  fi
  git -C "$DEPOT" diff --quiet "$ANCIEN" "$cible" -- deploy/maj deploy/sonde deploy/taches deploy/sauvegarde deploy/secours || note+="
Des fichiers installés sur le serveur ont changé : réinstalle-les (docs/MISE_A_JOUR_SERVEUR.md)."
  # Le cache de construction a déjà rempli le disque : 10 Go au plus. L'option a changé de nom : --keep-storage sur
  # les Docker qui ne connaissent pas --max-used-space. Aide lue en entier avant la recherche (pipefail).
  local aide limite=--max-used-space
  aide=$(docker_ builder prune --help 2>&1) || aide=""
  [[ $aide == *--max-used-space* ]] || limite=--keep-storage
  docker_ builder prune -af "$limite" 10GB >/dev/null || echo "maj : cache de construction non limité" >&2
  prevenir "GameNight : mise à jour réussie (${ANCIEN:0:9} → ${cible:0:9}).$note"
}

main "$@"; exit
