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
version=$(version_base SRC) || exit 2
choisir_outils "$version"
# Une base vide n'est pas une réussite : elle ferait effacer les bonnes sauvegardes un mois plus tard.
[ "$(nb_tables SRC)" -gt 0 ] || refus "la base $SRC_BASE ne contient aucune table : rien n'est sauvegardé ni effacé"

dossier=${GN_SAUVEGARDES:-/opt/gn/sauvegardes}
mkdir -p "$dossier"
fichier=$dossier/auto-$(date +%Y%m%d-%H%M%S-%N).dump
exporter SRC "$fichier"
echo "Sauvegarde OK : $fichier"

# Images des membres (volume « images ») : une archive complète par jour, 7 gardées. L'échec est visible, la base est déjà sauvée.
images=${GN_IMAGES:-/images}
if [ -d "$images" ] && [ -n "$(find "$images" -type f ! -name '*.partiel' -print -quit)" ]; then
  archive=$dossier/images-$(date +%Y%m%d-%H%M%S-%N).tar
  tar -C "$images" --exclude='*.partiel' -cf "$archive.partiel" .
  tar -tf "$archive.partiel" > /dev/null
  mv "$archive.partiel" "$archive"
  echo "Images OK : $archive"
  find "$dossier" -maxdepth 1 -type f \( -name 'images-*.tar' -mmin "+$((7 * 1440))" -o -name 'images-*.tar.partiel' -mmin +1440 \) \
    ! -path "$archive" -print -delete | sed 's/^/Effacé : /'
fi

# Tous les .dump du dossier (copies et essais compris), sauf celui qui vient d'être fait ; et les restes d'un arrêt brutal.
find "$dossier" -maxdepth 1 -type f \( -name '*.dump' -mmin "+$((jours * 1440))" -o -name '*.dump.partiel' -mmin +1440 \) \
  ! -path "$fichier" -print -delete | sed 's/^/Effacé : /'
