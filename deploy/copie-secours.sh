#!/usr/bin/env bash
# Sur le serveur maison (en root) : vérifie que le secours Vercel est en pause, puis y recopie la base (#1151).
# Sans cette annonce, sa base est peut-être encore celle que le site écrit : rien n'est touché.
# Réglages : /opt/gn/secours.env (SECOURS_URL, SECOURS_DATABASE_URL). Options transmises à secours-miroir.sh.
set -euo pipefail
reglages=${GN_DIR:-/opt/gn}/secours.env
url=$(sed -n "s/^SECOURS_URL=['\"]\{0,1\}\([^'\"]*\)['\"]\{0,1\}\$/\1/p" "$reglages")
[ -n "$url" ] || { echo "REFUS : SECOURS_URL manque dans $reglages" >&2; exit 2; }
entetes=$(curl -sS -I --max-time 20 "${url%/}/favicon.ico")
grep -qi '^x-gn-lecture-seule:' <<<"$entetes" \
  || { echo "REFUS : $url n'annonce pas la lecture seule (READ_ONLY_MODE=true puis redéploiement). Rien n'a été écrit." >&2; exit 2; }
exec "${GN_DOCKER:-docker}" compose -f "$(dirname "$0")/compose.yaml" run --rm -T -e SECOURS_EN_PAUSE=oui outils /outils/secours-miroir.sh "$@"
