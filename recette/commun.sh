# Fonctions communes, à sourcer. Aucune valeur secrète.
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash sous Windows : ne pas réécrire les chemins des conteneurs
RECETTE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
GN_CODE=$(cd "${GN_CODE:-$RECETTE/..}" && pwd)
export GN_PORT=${GN_PORT:-3400} GN_PORT_BASE=${GN_PORT_BASE:-55600} GN_PORT_FAUX=${GN_PORT_FAUX:-3490} GN_PORT_FAUX_TLS=${GN_PORT_FAUX_TLS:-3491}
FAUX=http://127.0.0.1:$GN_PORT_FAUX
APPLI=http://127.0.0.1:$GN_PORT
mkdir -p "$RECETTE/.etat" "$RECETTE/donnees"
[ -f "$RECETTE/.etat/interrupteurs.txt" ] || : > "$RECETTE/.etat/interrupteurs.txt"

dc() { docker compose --project-directory "$RECETTE" -f "$RECETTE/compose.yaml" "$@"; }
dire() { printf '\n▶ %s\n' "$*"; }
arret() { printf '✗ %s\n' "$*" >&2; exit 1; }
en_marche() { [ -n "$(dc ps -q --status running "$1" 2>/dev/null)" ]; }
sql() { dc exec -T base psql -h 127.0.0.1 -U recette -d "${BASE:-gamenight_recette}" -v ON_ERROR_STOP=1 -qAt "$@"; }
