#!/usr/bin/env bash
# Prouve qu'une sauvegarde se restaure : dans une base jetable « gamenight_essai_restauration », puis contrôles.
# ESSAI par défaut : rien n'est écrit. La base du serveur est seulement lue.
#   essai-restauration.sh [--fichier=/sauvegardes/x.dump] [--executer --confirmation="TESTER LA RESTAURATION"]
# Sans --fichier : une sauvegarde neuve de la base du serveur est faite, restaurée et comparée à elle.
set -euo pipefail
umask 077
source "$(dirname "$0")/lib-base.sh"

executer=non confirmation= fichier=
for a in "$@"; do
  case "$a" in
    --executer) executer=oui ;;
    --confirmation=*) confirmation=${a#*=} ;;
    --fichier=*) fichier=${a#*=} ;;
    *) refus "option inconnue : $a" ;;
  esac
done

url=${CIBLE_DATABASE_URL:-postgresql://gamenight:${POSTGRES_PASSWORD:?POSTGRES_PASSWORD manque}@db:5432/gamenight}
lire_url SRC "$url"
lire_url TMP "$url"
TMP_BASE=gamenight_essai_restauration
exiger_locale TMP
[ "$SRC_BASE" != "$TMP_BASE" ] || refus "la base à sauvegarder ne peut pas être la base d'essai"
[ -z "$fichier" ] || [ -r "$fichier" ] || refus "fichier illisible : $fichier"
dossier=${GN_SAUVEGARDES:-/opt/gn/sauvegardes}
choisir_outils "$(TMP_BASE=postgres; majeure TMP)"

if [ "$executer" = non ]; then
  echo "Base du serveur : $SRC_HOTE/$SRC_BASE : $(resume "$(empreinte SRC)")"
  echo "Sauvegarde à restaurer : ${fichier:-une neuve, dans $dossier}"
  echo "ESSAI : rien n'a été écrit. La base $TMP_BASE sera recréée puis supprimée."
  echo "Pour tester : ajoute --executer --confirmation=\"TESTER LA RESTAURATION\""
  exit 0
fi
[ "$confirmation" = "TESTER LA RESTAURATION" ] || refus 'confirmation attendue : --confirmation="TESTER LA RESTAURATION"'

attendu=
if [ -z "$fichier" ]; then
  mkdir -p "$dossier"
  fichier=$dossier/sauvegarde-$(date +%Y%m%d-%H%M%S).dump
  attendu=$(empreinte SRC)
  lecture SRC pg_dump --format=custom --schema=public --no-owner --no-privileges --file="$fichier"
  [ "$attendu" = "$(empreinte SRC)" ] || { echo "Note : la base a changé pendant la sauvegarde, comparaison exacte impossible."; attendu=; }
  echo "Sauvegarde : $fichier"
fi

admin TMP "drop database if exists $TMP_BASE with (force)"
admin TMP "create database $TMP_BASE"
trap 'admin TMP "drop database if exists $TMP_BASE with (force)"' EXIT
restaurer TMP "$fichier"
obtenu=$(empreinte TMP)
migrations=$(sql TMP 'select count(*) from _prisma_migrations where finished_at is not null')

if [ -n "$attendu" ] && [ "$attendu" != "$obtenu" ]; then
  echo "ÉCHEC : la restauration diffère de la base (< base, > restauration) :" >&2
  diff <(echo "$attendu") <(echo "$obtenu") >&2 || true
  exit 1
fi
[ "$migrations" -gt 0 ] || { echo "ÉCHEC : aucune migration dans la sauvegarde restaurée." >&2; exit 1; }
echo "RESTAURATION OK : $(resume "$obtenu"), $migrations migrations.$([ -z "$attendu" ] || echo ' Identique à la base du serveur.')"
