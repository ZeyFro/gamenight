#!/usr/bin/env bash
# Remet une sauvegarde dans la base du serveur (base perdue ou abîmée). ESSAI par défaut : rien n'est écrit.
#   restaurer.sh                                  liste les sauvegardes
#   restaurer.sh --fichier=/sauvegardes/x.dump    essai
#   restaurer.sh --fichier=/sauvegardes/x.dump --executer --confirmation="REMPLACER gamenight"
# La sauvegarde est d'abord restaurée à part : la base actuelle n'est remplacée que si tout a réussi, et après avoir
# été enregistrée dans un fichier « avant-restauration-*.dump ».
set -euo pipefail
umask 077
source "$(dirname "$0")/lib-base.sh"

executer=non confirmation= fichier= sans_copie=non
for a in "$@"; do
  case "$a" in
    --executer) executer=oui ;;
    --confirmation=*) confirmation=${a#*=} ;;
    --fichier=*) fichier=${a#*=} ;;
    --sans-copie-de-la-base-actuelle) sans_copie=oui ;;
    *) refus "option inconnue : $a" ;;
  esac
done

dossier=${GN_SAUVEGARDES:-/opt/gn/sauvegardes}
if [ -z "$fichier" ]; then
  echo "Sauvegardes disponibles, la plus récente en dernier (heure de Paris) :"
  TZ=Europe/Paris find "$dossier" -maxdepth 1 -type f -name '*.dump' -printf '%TY-%Tm-%Td %TH:%TM  %p\n' | sort
  echo "Choisis-en une, puis ajoute --fichier=… (rien n'a été écrit)."
  exit 0
fi
[ -r "$fichier" ] || refus "fichier illisible : $fichier"

url=${CIBLE_DATABASE_URL:-postgresql://gamenight:${POSTGRES_PASSWORD:?POSTGRES_PASSWORD manque}@db:5432/gamenight}
lire_url CIB "$url"
lire_url TMP "$url"
exiger_locale CIB
exiger_nom_simple "$CIB_BASE"
TMP_BASE=${CIB_BASE}_restauration
[ "$CIB_BASE" != postgres ] || refus "la cible ne peut pas être la base « postgres »"
version=$(CIB_BASE=postgres; version_base CIB) || exit 2
choisir_outils "$version"
pg_restore --file=/dev/null "$fichier" || refus "cette sauvegarde est abîmée ou incomplète : choisis-en une autre. Rien n'a été écrit."

existe=$(admin CIB "select count(*) from pg_database where datname = '$CIB_BASE'")

# Une coupure entre la mise de côté et la suppression laisse l'ancienne base sur le disque, comptes supprimés compris.
signaler_anciennes() {
  local nom
  for nom in $(admin CIB "select datname from pg_database where starts_with(datname, '${CIB_BASE}_ancienne_') order by 1"); do
    echo "À SAVOIR : une ancienne base est restée de côté, intacte : $nom. Elle prend de la place et garde les comptes supprimés depuis."
    echo "  La supprimer : docker compose -f deploy/compose.yaml exec db psql -U gamenight -d postgres -c 'drop database $nom'"
    echo "  Si la base « $CIB_BASE » n'existe plus, la remettre : … -c 'alter database $nom rename to \"$CIB_BASE\"'"
  done
}
phrase="REMPLACER $CIB_BASE"
if [ "$executer" = non ]; then
  if [ "$existe" != 0 ]; then
    echo "Base actuelle : $(resume "$(empreinte CIB)")"
  fi
  # Le double de la base actuelle, et au moins dix fois le fichier : une base restaurée pèse bien plus que sa sauvegarde.
  place=$(( $(wc -c <"$fichier") * 10 ))
  if [ "$existe" != 0 ]; then
    actuelle=$(sql CIB 'select 2 * pg_database_size(current_database())')
    [ "$actuelle" -le "$place" ] || place=$actuelle
  fi
  echo "Place libre nécessaire : au moins $(( place / 1048576 + 1 )) Mo."
  signaler_anciennes
  echo "Sauvegarde : $fichier (relue en entier, elle est lisible)"
  echo "ESSAI : rien n'a été écrit. Pour restaurer : ajoute --executer --confirmation=\"$phrase\""
  exit 0
fi
[ "$confirmation" = "$phrase" ] || refus "confirmation attendue : --confirmation=\"$phrase\""
# Un seul lancement à la fois : le second recréerait la base d'essai sous les pieds du premier.
[ -d "$dossier" ] || refus "dossier de sauvegardes introuvable : $dossier. Rien n'a été écrit."
exec 9<"$dossier"
flock -n 9 || refus "une restauration est déjà en cours. Attends qu'elle finisse."
refuser_si_appli_allumee
exiger_sans_connexion CIB

admin TMP "drop database if exists $TMP_BASE with (force)"
admin TMP "create database $TMP_BASE"
nettoyer() {
  local code=$?
  # D'abord la conclusion : si PostgreSQL est arrêté, le nettoyage échoue à son tour. Après un « REFUS », tout est dit
  # (psql sort aussi en code 2 quand la base ne répond plus : le code seul ne suffit pas).
  if [ "$code" != 0 ] && [ "${REFUS_DIT:-}" != oui ]; then
    if [ -n "${mise_de_cote:-}" ]; then
      echo "ÉCHEC : la restauration s'est arrêtée pendant l'échange. L'ancienne base est intacte, sous le nom $mise_de_cote ou « $CIB_BASE ». Ne relance rien." >&2
    else
      echo "ÉCHEC : la restauration s'est arrêtée, la base actuelle n'a pas été touchée. La cause est écrite au-dessus." >&2
    fi
  fi
  admin TMP "drop database if exists $TMP_BASE with (force)" || true
}
trap nettoyer EXIT
restaurer TMP "$fichier"
[ "$(sql TMP 'select count(*) from _prisma_migrations where finished_at is not null')" -gt 0 ] \
  || refus "cette sauvegarde ne contient aucune migration : ce n'est pas une base GameNight. La base actuelle n'a pas été touchée."
obtenu=$(empreinte TMP)

if [ "$existe" != 0 ] && [ "$sans_copie" = non ]; then
  ancienne=$dossier/avant-restauration-$(date +%Y%m%d-%H%M%S-%N).dump
  # Dans un sous-shell : son nettoyage ne remplace pas celui de la base d'essai.
  (exporter CIB "$ancienne") || refus "la base actuelle n'a pas pu être enregistrée : elle n'a pas été touchée. Si elle est abîmée et que tu acceptes de la perdre, ajoute --sans-copie-de-la-base-actuelle."
  echo "Base actuelle enregistrée avant remplacement : $ancienne"
fi
refuser_si_appli_allumee # la restauration a pu durer : on revérifie juste avant
# L'ancienne base est d'abord mise de côté, et n'est supprimée qu'une fois la nouvelle en place.
ecartee=${CIB_BASE}_ancienne_$(date +%Y%m%d%H%M%S)
if [ "$existe" != 0 ]; then
  admin CIB "alter database \"$CIB_BASE\" rename to $ecartee" \
    || refus "la base actuelle est utilisée : elle n'a pas été touchée."
  mise_de_cote=$ecartee
fi
if ! admin CIB "alter database $TMP_BASE rename to \"$CIB_BASE\""; then
  if [ "$existe" != 0 ]; then
    admin CIB "alter database $ecartee rename to \"$CIB_BASE\"" \
      || refus "la base restaurée n'a pas pu prendre la place. L'ancienne base est conservée sous le nom $ecartee."
  fi
  refus "la base restaurée n'a pas pu prendre la place : la base actuelle a été remise."
fi
trap - EXIT
[ "$existe" = 0 ] || admin CIB "drop database $ecartee" || echo "À SAVOIR : l'ancienne base est restée sous le nom $ecartee."
sur CIB psql -X -q -v ON_ERROR_STOP=1 -c 'analyze'
echo "BASE RESTAURÉE : $(resume "$obtenu")."
signaler_anciennes
