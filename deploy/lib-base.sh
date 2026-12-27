# Fonctions communes à copie-base.sh et essai-restauration.sh. À lire avec `source`.
# Les mots de passe passent par les variables PG* d'un sous-shell : jamais en argument, jamais affichés.

refus() { REFUS_DIT=oui; echo "REFUS : $*" >&2; exit 2; }

decoder() { local v=${1//\\/\\\\}; printf '%b' "${v//%/\\x}"; }

# lire_url <préfixe> <url> : remplit <préfixe>_HOTE, _PORT, _USER, _PASS, _BASE, _SSL, _LIAISON.
lire_url() {
  local p=$1 url=$2 q
  [[ $url =~ ^postgres(ql)?://([^:@/]+)(:([^@/]*))?@([^:/?@]+)(:([0-9]+))?/([^?]+)(\?(.*))?$ ]] \
    || refus "adresse de base illisible pour $p (attendu postgresql://utilisateur:motdepasse@hote:5432/base ; dans le mot de passe, @ s'écrit %40)"
  printf -v "${p}_USER" '%s' "$(decoder "${BASH_REMATCH[2]}")"
  printf -v "${p}_PASS" '%s' "$(decoder "${BASH_REMATCH[4]}")"
  printf -v "${p}_HOTE" '%s' "${BASH_REMATCH[5]}"
  printf -v "${p}_PORT" '%s' "${BASH_REMATCH[7]:-5432}"
  printf -v "${p}_BASE" '%s' "$(decoder "${BASH_REMATCH[8]}")"
  q="&${BASH_REMATCH[10]:-}"
  local ssl=prefer liaison=prefer
  [[ $q =~ \&sslmode=([a-z-]+) ]] && ssl=${BASH_REMATCH[1]}
  [[ $q =~ \&channel_binding=([a-z]+) ]] && liaison=${BASH_REMATCH[1]}
  printf -v "${p}_SSL" '%s' "$ssl"
  printf -v "${p}_LIAISON" '%s' "$liaison"
}

# sur <préfixe> <commande…> : lance la commande branchée sur cette base.
sur() (
  p=$1; shift
  h=${p}_HOTE; o=${p}_PORT; u=${p}_USER; m=${p}_PASS; b=${p}_BASE; s=${p}_SSL; l=${p}_LIAISON
  export PGHOST=${!h} PGPORT=${!o} PGUSER=${!u} PGPASSWORD=${!m} PGDATABASE=${!b} PGSSLMODE=${!s} PGCHANNELBINDING=${!l}
  export PGCONNECT_TIMEOUT=15
  exec "$@"
)

# Lecture seule imposée par le serveur : toute écriture dans cette base échoue.
lecture() { local p=$1; shift; PGOPTIONS='-c default_transaction_read_only=on' sur "$p" "$@"; }

sql() { local p=$1; shift; lecture "$p" psql -X -q -A -t -v ON_ERROR_STOP=1 -c "$*"; }

# Ordre d'administration (création ou suppression d'une base) sur la base « postgres » du serveur cible.
admin() ( p=$1; shift; printf -v "${p}_BASE" postgres; PGOPTIONS='-c client_min_messages=warning' sur "$p" psql -X -q -A -t -v ON_ERROR_STOP=1 -c "$*" )

exiger_locale() {
  local h=${1}_HOTE
  case "${!h}" in db|127.0.0.1|localhost|'[::1]') ;; *) refus "la base à écrire doit être sur ce serveur (hôte db ou 127.0.0.1), pas ${!h}" ;; esac
}

exiger_nom_simple() { [[ $1 =~ ^[a-z0-9_]+$ ]] || refus "nom de base inattendu : $1"; }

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

# exiger_sans_connexion <préfixe> : refuse si quelqu'un utilise la base.
exiger_sans_connexion() {
  local b=${1}_BASE essai ouvertes
  for essai in 1 2 3 4 5; do # nos propres lectures mettent un instant à se fermer
    ouvertes=$(admin "$1" "select count(*) from pg_stat_activity where datname = '${!b}' and backend_type = 'client backend'")
    [ "$ouvertes" != 0 ] || break
    sleep 1
  done
  [ "$ouvertes" = 0 ] || refus "$ouvertes connexion(s) ouverte(s) sur ${!b} : une application l'utilise. Rien n'a été écrit. Après la bascule, ne relance jamais la copie. Avant : arrête l'application (docker compose -f deploy/compose.yaml stop app)."
}

# Une ligne par contrôle : lignes de chaque table, séquences, nombre d'index et de contraintes (schéma public).
empreinte() {
  sql "$1" "
    select 'lignes ' || c.relname || ' ' || (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text
      from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind in ('r','p')
    union all select 'sequence ' || sequencename || ' ' || coalesce(last_value::text, 'neuve') from pg_sequences where schemaname = 'public'
    union all select 'index ' || count(*) from pg_indexes where schemaname = 'public'
    union all select 'contraintes ' || count(*) from pg_constraint where connamespace = 'public'::regnamespace
    order by 1"
}

resume() { awk '$1 == "lignes" { t++; n += $3 } END { printf "%d tables, %d lignes", t, n }' <<<"$1"; }

nb_tables() { sql "$1" "select count(*) from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind in ('r','p')"; }

majeure() { sql "$1" "select current_setting('server_version_num')::int / 10000"; }

# exporter <préfixe> <fichier> : sous un nom provisoire, relu en entier, puis renommé. Un arrêt en route (disque plein, base
# coupée) ne laisse jamais de fichier à moitié écrit sous le nom d'une vraie sauvegarde.
exporter() {
  partiel=$2.partiel
  trap 'rm -f "$partiel"' EXIT
  # Enchaînés à la main : appelée derrière « || », bash y ignore « set -e » et un échec passait inaperçu.
  lecture "$1" pg_dump --format=custom --schema=public --no-owner --no-privileges --file="$partiel" \
    && pg_restore --file=/dev/null "$partiel" \
    && mv "$partiel" "$2" \
    || { rm -f "$partiel"; return 1; }
  trap - EXIT
}

# version_base <préfixe> : version majeure du serveur, avec un message clair s'il ne répond pas.
version_base() {
  local h=${1}_HOTE b=${1}_BASE
  majeure "$1" || refus "la base ${!b} (${!h}) ne répond pas : elle est arrêtée, ou l'adresse ou le mot de passe est faux. Rien n'a été écrit."
}

# pg_dump et pg_restore doivent avoir la MÊME version majeure que la base écrite : une version plus récente produit des
# ordres que le serveur ne connaît pas (« transaction_timeout »), une plus ancienne ne sait pas lire la source.
# Cherche GN_PG_BIN, puis /usr/lib/postgresql/<version>/bin, puis le PATH ; refuse avant toute écriture.
choisir_outils() {
  local v=$1 dossier=${GN_PG_BIN:-/usr/lib/postgresql/$1/bin} d r
  [ ! -x "$dossier/pg_dump" ] || PATH=$dossier:$PATH
  d=$(pg_dump --version | grep -oE '[0-9]+' | head -n 1)
  r=$(pg_restore --version | grep -oE '[0-9]+' | head -n 1)
  [ "$d" = "$v" ] && [ "$r" = "$v" ] || refus "le serveur est en PostgreSQL $v mais pg_dump est en $d et pg_restore en $r. Rien n'a été écrit. Lance le script par « docker compose -f deploy/compose.yaml run --rm outils … » (mêmes versions), ou installe les outils PostgreSQL $v."
}

# restaurer <préfixe> <fichier> : dans une base VIDE, tout ou rien.
restaurer() {
  sur "$1" psql -X -q -v ON_ERROR_STOP=1 -c 'drop schema if exists public'
  local b=${1}_BASE
  sur "$1" pg_restore --single-transaction --exit-on-error --no-owner --no-privileges --dbname="${!b}" "$2"
}
