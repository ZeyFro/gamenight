#!/usr/bin/env bash
# Sauvegarde la base du serveur, vérifie le fichier, puis efface les anciennes (données personnelles).
# Lancée chaque nuit par gamenight-sauvegarde.timer, dans le conteneur « outils » : /outils/sauvegarde.sh
# La base est seulement lue. Rien n'est effacé si la sauvegarde du jour n'a pas réussi.
set -euo pipefail
umask 077
source "$(dirname "$0")/lib-base.sh"

jours=${GN_CONSERVATION_JOURS:-30}
[[ $jours =~ ^[0-9]+$ ]] && [ "$jours" -ge 7 ] || refus "GN_CONSERVATION_JOURS doit être un nombre de jours, 7 au moins"
url=${CIBLE_DATABASE_URL:-postgresql://gamenight:${POSTGRES_PASSWORD:?POSTGRES_PASSWORD manque}@db:5432/gamenight}
lire_url SRC "$url"
exiger_locale SRC
choisir_outils "$(majeure SRC)"
# Une base vide n'est pas une réussite : elle ferait effacer les bonnes sauvegardes un mois plus tard.
[ "$(nb_tables SRC)" -gt 0 ] || refus "la base $SRC_BASE ne contient aucune table : rien n'est sauvegardé ni effacé"

dossier=${GN_SAUVEGARDES:-/opt/gn/sauvegardes}
mkdir -p "$dossier"
fichier=$dossier/auto-$(date +%Y%m%d-%H%M%S-%N).dump
trap 'rm -f "$fichier.partiel"' EXIT
lecture SRC pg_dump --format=custom --schema=public --no-owner --no-privileges --file="$fichier.partiel"
pg_restore --file=/dev/null "$fichier.partiel" # relit tout le fichier : une sauvegarde tronquée échoue ici
mv "$fichier.partiel" "$fichier"
echo "Sauvegarde OK : $fichier"

# Tous les .dump du dossier (copies et essais compris), sauf celui qui vient d'être fait ; et les restes d'un arrêt brutal.
find "$dossier" -maxdepth 1 -type f \( -name '*.dump' -mmin "+$((jours * 1440))" -o -name '*.dump.partiel' -mmin +1440 \) \
  ! -path "$fichier" -print -delete | sed 's/^/Effacé : /'
