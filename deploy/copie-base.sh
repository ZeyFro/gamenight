#!/usr/bin/env bash
# Copie la base source (Neon) dans la base PostgreSQL du serveur. ESSAI par défaut : rien n'est écrit.
#   copie-base.sh
#   copie-base.sh --executer --confirmation="ECRIRE DANS gamenight"
#   copie-base.sh --executer --remplacer --confirmation="EFFACER ET ECRIRE DANS gamenight"
# SOURCE_DATABASE_URL : base lue, jamais écrite. CIBLE_DATABASE_URL (ou POSTGRES_PASSWORD) : base du serveur.
set -euo pipefail
umask 077
source "$(dirname "$0")/lib-base.sh"

executer=non remplacer=non confirmation=
for a in "$@"; do
  case "$a" in
    --executer) executer=oui ;;
    --remplacer) remplacer=oui ;;
    --confirmation=*) confirmation=${a#*=} ;;
    *) refus "option inconnue : $a" ;;
  esac
done

[ -n "${SOURCE_DATABASE_URL:-}" ] || refus "SOURCE_DATABASE_URL est vide"
lire_url SRC "$SOURCE_DATABASE_URL"
lire_url CIB "${CIBLE_DATABASE_URL:-postgresql://gamenight:${POSTGRES_PASSWORD:?POSTGRES_PASSWORD manque}@db:5432/gamenight}"
case "$SRC_HOTE" in *-pooler*) refus "donne l'adresse DIRECTE de la source (sans « -pooler » dans l'hôte)" ;; esac
exiger_locale CIB
exiger_nom_simple "$CIB_BASE"
[ "$CIB_BASE" != postgres ] || refus "la cible ne peut pas être la base « postgres »"
[ "$SRC_HOTE:$SRC_PORT/$SRC_BASE" != "$CIB_HOTE:$CIB_PORT/$CIB_BASE" ] || refus "la source et la cible sont la même base"

v_src=$(majeure SRC)
v_cib=$(CIB_BASE=postgres; majeure CIB)
[ "$v_cib" -ge "$v_src" ] \
  || refus "la source est en PostgreSQL $v_src, plus récente que le serveur ($v_cib). Rien n'a été écrit. Il faut changer l'image postgres de deploy/compose.yaml avant de créer la base : arrête-toi et préviens Claude."
choisir_outils "$v_cib"

existe=$(admin CIB "select count(*) from pg_database where datname = '$CIB_BASE'")
tables_cible=0
[ "$existe" = 0 ] || tables_cible=$(nb_tables CIB)
avant=$(empreinte SRC)
autres=$(sql SRC "select string_agg(nspname, ', ') from pg_namespace where nspname !~ '^pg_' and nspname not in ('information_schema','public')")

echo "Source : $SRC_HOTE/$SRC_BASE (PostgreSQL $v_src, lecture seule) : $(resume "$avant")"
echo "Cible  : $CIB_HOTE/$CIB_BASE (PostgreSQL $v_cib) : $tables_cible table(s) aujourd'hui"
[ -z "$autres" ] || echo "Schémas non copiés (l'application n'utilise que public) : $autres"

phrase="ECRIRE DANS $CIB_BASE"
[ "$remplacer" = non ] || phrase="EFFACER ET ECRIRE DANS $CIB_BASE"
if [ "$executer" = non ]; then
  echo "ESSAI : rien n'a été écrit. Pour copier : ajoute --executer --confirmation=\"$phrase\""
  [ "$tables_cible" = 0 ] || echo "La cible n'est pas vide : il faudra aussi --remplacer (elle sera effacée)."
  exit 0
fi
[ "$confirmation" = "$phrase" ] || refus "confirmation attendue : --confirmation=\"$phrase\""
[ "$tables_cible" = 0 ] || [ "$remplacer" = oui ] || refus "la cible contient $tables_cible table(s) ; ajoute --remplacer pour l'effacer"

# Sans visiteur, l'application n'a aucune connexion ouverte : on regarde aussi si elle est allumée. Sur le réseau de compose, le
# nom « app » n'existe que si son conteneur est en marche ; hors conteneur, on essaie le port publié sur la machine.
refuser_si_appli_allumee() {
  local cible h p
  for cible in ${GN_APPLI:-app:3000 127.0.0.1:${GN_PORT:-3000}}; do
    h=${cible%:*} p=${cible##*:}
    if { [ "$h" != 127.0.0.1 ] && getent hosts "$h" >/dev/null; } || timeout 3 bash -c 'exec 3<>"/dev/tcp/$0/$1"' "$h" "$p" 2>/dev/null; then
      refus "l'application tourne ($cible). Rien n'a été effacé. Après la bascule, ne relance jamais la copie. Avant : arrête-la (docker compose -f deploy/compose.yaml stop app)."
    fi
  done
}

# Remplacer efface la base du serveur : jamais tant qu'une application tourne ou l'utilise (après la bascule, des membres y écrivent).
if [ "$remplacer" = oui ] && [ "$existe" != 0 ]; then
  refuser_si_appli_allumee
  for essai in 1 2 3 4 5; do # nos propres lectures mettent un instant à se fermer
    ouvertes=$(admin CIB "select count(*) from pg_stat_activity where datname = '$CIB_BASE' and backend_type = 'client backend'")
    [ "$ouvertes" != 0 ] || break
    sleep 1
  done
  [ "$ouvertes" = 0 ] || refus "$ouvertes connexion(s) ouverte(s) sur $CIB_BASE : une application l'utilise. Rien n'a été écrit. Après la bascule, ne relance jamais la copie. Avant : arrête l'application (docker compose -f deploy/compose.yaml stop app)."
fi

dossier=${GN_SAUVEGARDES:-/opt/gn/sauvegardes}
mkdir -p "$dossier"
fichier=$dossier/copie-$(date +%Y%m%d-%H%M%S).dump
lecture SRC pg_dump --format=custom --schema=public --no-owner --no-privileges --file="$fichier"
echo "Copie de la source enregistrée : $fichier"

if [ "$remplacer" = oui ] && [ "$tables_cible" != 0 ]; then
  ancienne=$dossier/avant-remplacement-$(date +%Y%m%d-%H%M%S-%N).dump
  lecture CIB pg_dump --format=custom --schema=public --no-owner --no-privileges --file="$ancienne"
  pg_restore --list "$ancienne" >/dev/null
  echo "Ancienne base du serveur enregistrée avant effacement : $ancienne"
fi
# Sans « with (force) » : si une connexion est apparue entre-temps, PostgreSQL refuse et la base reste.
[ "$remplacer" = non ] || [ "$existe" = 0 ] || refuser_si_appli_allumee # la copie a pu durer : on revérifie juste avant
[ "$remplacer" = non ] || admin CIB "drop database if exists \"$CIB_BASE\""
[ "$(admin CIB "select count(*) from pg_database where datname = '$CIB_BASE'")" != 0 ] || admin CIB "create database \"$CIB_BASE\""
restaurer CIB "$fichier"
sur CIB psql -X -q -v ON_ERROR_STOP=1 -c 'analyze'

apres=$(empreinte CIB)
source_apres=$(empreinte SRC)
if [ "$avant" != "$source_apres" ]; then
  echo "ÉCHEC : la source a changé pendant la copie. Mets-la en lecture seule, puis relance avec --remplacer." >&2
  exit 1
fi
if [ "$avant" != "$apres" ]; then
  echo "ÉCHEC : la cible diffère de la source (< source, > cible) :" >&2
  diff <(echo "$avant") <(echo "$apres") >&2 || true
  exit 1
fi
echo "CONTRÔLES OK : $(resume "$apres"), séquences, index et contraintes identiques."
