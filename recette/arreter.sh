#!/usr/bin/env bash
# recette/arreter.sh          arrête tout, garde les données
# recette/arreter.sh --tout   supprime aussi les données, les certificats et l'image de l'application
. "$(dirname "$0")/commun.sh"
if [ "${1:-}" = --tout ]; then
  dc down -v --remove-orphans
  docker image rm gn-recette-appli:local gn-recette-faux:local gn-recette-base:local 2>/dev/null || true
else
  dc down --remove-orphans
fi
