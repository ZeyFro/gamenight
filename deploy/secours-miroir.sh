#!/usr/bin/env bash
# Recopie la base du serveur dans celle du secours (Neon), pour qu'un compte supprimé ou exclu en disparaisse aussi (#1151).
# Lancé par copie-secours.sh, jamais à la main sans lui : c'est lui qui vérifie que Vercel est en pause.
#   secours-miroir.sh                                              copie si quelque chose a été retiré, sinon toutes les 12 h
#   secours-miroir.sh --premiere --confirmation="ECRASER <hôte>/<base>"   première copie, faite à la main
# SECOURS_DATABASE_URL : base ÉCRASÉE (adresse directe). CIBLE_DATABASE_URL (ou POSTGRES_PASSWORD) : base du serveur, lue.
set -euo pipefail
umask 077
source "$(dirname "$0")/lib-base.sh"

premiere=non confirmation=
for a in "$@"; do
  case "$a" in
    --premiere) premiere=oui ;;
    --confirmation=*) confirmation=${a#*=} ;;
    *) refus "option inconnue : $a" ;;
  esac
done

[ "${SECOURS_EN_PAUSE:-}" = oui ] || refus "lance deploy/copie-secours.sh : il vérifie d'abord que Vercel est en pause"
[ -n "${SECOURS_DATABASE_URL:-}" ] || refus "SECOURS_DATABASE_URL est vide"
lire_url SEC "$SECOURS_DATABASE_URL"
lire_url SRV "${CIBLE_DATABASE_URL:-postgresql://gamenight:${POSTGRES_PASSWORD:?POSTGRES_PASSWORD manque}@db:5432/gamenight}"
exiger_locale SRV
case "$SEC_HOTE" in *-pooler*) refus "donne l'adresse DIRECTE du secours (sans « -pooler » dans l'hôte)" ;; esac
locale() { case "$1" in db|127.0.0.1|localhost|'[::1]') echo local ;; *) echo "$1" ;; esac; }
[ "$(locale "$SEC_HOTE"):$SEC_PORT/$SEC_BASE" != "$(locale "$SRV_HOTE"):$SRV_PORT/$SRV_BASE" ] || refus "le secours et le serveur sont la même base"

v_srv=$(version_base SRV) || exit 2
v_sec=$(version_base SEC) || exit 2
[ "$v_sec" -ge "$v_srv" ] || refus "le secours est en PostgreSQL $v_sec, plus ancien que le serveur ($v_srv)"
choisir_outils "$v_sec"

pret=$(sql SEC "select to_regclass('gn_secours.copie') is not null")
if [ "$premiere" = oui ]; then
  [ "$confirmation" = "ECRASER $SEC_HOTE/$SEC_BASE" ] || refus "confirmation attendue : --confirmation=\"ECRASER $SEC_HOTE/$SEC_BASE\""
else
  [ "$pret" = t ] || refus "la première copie se fait à la main (--premiere), voir docs/GUIDE_JOUR_J.md"
fi

# Ce qui doit faire disparaître quelque chose du secours : suppressions de compte, exclusions, coupures de session.
traces=$(sql SRV "select md5(concat_ws('|',
  (select string_agg(id, ',' order by id) from \"AccountDeletionLog\"),
  (select string_agg(\"communityId\" || ':' || \"userId\" || ':' || status, ',' order by \"communityId\", \"userId\") from \"Membership\" where status <> 'ACTIVE'),
  (select string_agg(id || ':' || status, ',' order by id) from \"Community\" where status <> 'ACTIVE'),
  (select string_agg(id || ':' || \"forceReloginAt\", ',' order by id) from \"User\" where \"forceReloginAt\" is not null)))")

dossier=${GN_SAUVEGARDES:-/opt/gn/sauvegardes}
mkdir -p "$dossier"
etat=$dossier/secours-etat
anciennes= heure=0
[ ! -f "$etat" ] || read -r anciennes heure < "$etat"
if [ "$premiere" = non ] && [ "$traces" = "$anciennes" ] && [ $(($(date +%s) - heure)) -lt $((${SECOURS_COPIE_HEURES:-12} * 3600)) ]; then
  exit 0
fi

# Une base du serveur vidée ou abîmée ne doit pas écraser la seule autre copie.
membres=$(sql SRV 'select count(*) from "User"')
membres_secours=0
[ "$(sql SEC "select to_regclass('public.\"User\"') is not null")" != t ] || membres_secours=$(sql SEC 'select count(*) from "User"')
[ "$membres" -gt 0 ] && [ $((membres * 2)) -ge "$membres_secours" ] \
  || refus "le serveur n'a que $membres compte(s), le secours $membres_secours : rien n'a été écrit, préviens Claude"

# Quelque chose a été retiré : le secours se met en pause AVANT la copie, et y reste si elle échoue.
if [ "$pret" = t ] && [ "$traces" != "$anciennes" ]; then
  sur SEC psql -X -q -v ON_ERROR_STOP=1 -c 'delete from gn_secours.copie'
fi

pris=$(date -u +%Y-%m-%dT%H:%M:%SZ)
travail=$(mktemp -d)
exporter SRV "$travail/copie.dump"
trap 'rm -f "$travail"/copie.dump "$travail"/copie.sql; rmdir "$travail"' EXIT
# En un seul script et une seule transaction : le secours voit l'ancienne copie ou la nouvelle, jamais un mélange.
# Le SQL est d'abord écrit en entier : un flux coupé en route serait validé à moitié.
{ echo 'drop schema if exists public cascade;'
  pg_restore --no-owner --no-privileges --file=- "$travail/copie.dump"
  echo 'create schema if not exists gn_secours;'
  echo 'create table if not exists gn_secours.copie (une boolean primary key default true check (une), faite_le timestamptz not null);'
  echo "insert into gn_secours.copie (faite_le) values ('$pris') on conflict (une) do update set faite_le = excluded.faite_le;"
} > "$travail/copie.sql"
sur SEC psql -X -q -v ON_ERROR_STOP=1 --single-transaction --output=/dev/null --file="$travail/copie.sql"
echo "$traces $(date +%s)" > "$etat"
echo "SECOURS À JOUR : $membres compte(s), copie du $pris."
