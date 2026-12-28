#!/usr/bin/env bash
# Installe (ou réinstalle après un changement) la mise à jour du serveur. En root. N'allume pas le bouton Telegram.
set -euo pipefail
ICI=$(cd "$(dirname "$0")" && pwd)
GN=${GN_DIR:-/opt/gn}
UNITES=${GN_SYSTEMD:-/etc/systemd/system}
LIB=${GN_LIB:-/usr/local/lib/gamenight}
install -D -m 0755 "$ICI/maj.sh" "$LIB/maj.sh"
# La sonde porte l'alerte Telegram : les deux copies doivent être de la même version.
install -m 0755 "$ICI/../sonde/sonde.sh" "$LIB/sonde.sh"
install -m 0644 "$ICI/gamenight-maj.service" "$ICI/gamenight-maj.path" "$UNITES/"
# Seul dossier que le conteneur du bouton peut écrire (utilisateur 1000 de l'image node).
install -d -m 0700 "$GN/demandes"
chown 1000:1000 "$GN/demandes"
systemctl daemon-reload
systemctl enable --now gamenight-maj.path
echo "Mise à jour installée."
