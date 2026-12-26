#!/usr/bin/env bash
# minuteurs.sh installer | retirer | etat : minuteurs systemd de GameNight (à lancer avec sudo).
set -euo pipefail
ICI=$(cd "$(dirname "$0")" && pwd)
UNITES=${GN_SYSTEMD:-/etc/systemd/system}
LIB=${GN_LIB:-/usr/local/lib/gamenight}
# hosting-usage est installé mais pas démarré : sans plafond de stockage local, il n'a rien à surveiller.
NON_ACTIVES="hosting-usage"

noms() { for f in "$ICI"/minuteurs/*.timer; do n=${f##*@}; echo "${n%.timer}"; done; }

case "${1:-}" in
  installer)
    install -D -m 0755 "$ICI/appeler.sh" "$LIB/appeler.sh"
    install -m 0644 "$ICI/gamenight-tache@.service" "$ICI"/minuteurs/*.timer "$UNITES/"
    systemctl daemon-reload
    for n in $(noms); do
      case " $NON_ACTIVES " in *" $n "*) continue ;; esac
      systemctl enable --now "gamenight-tache@$n.timer"
    done
    echo "Minuteurs installés." ;;
  retirer)
    for n in $(noms); do
      systemctl disable --now "gamenight-tache@$n.timer" 2>/dev/null || true
      rm -f "$UNITES/gamenight-tache@$n.timer"
    done
    # Une tâche déjà lancée (en attente de l'application) appellerait encore après le retrait de son horaire.
    systemctl stop 'gamenight-tache@*.service'
    rm -f "$UNITES/gamenight-tache@.service" "$LIB/appeler.sh"
    systemctl daemon-reload
    # La tâche arrêtée ci-dessus resterait sinon « failed » (la sonde la signalerait). Sans échec à effacer : sans effet.
    systemctl reset-failed 'gamenight-tache@*' 2>/dev/null || true
    echo "Minuteurs retirés." ;;
  etat) systemctl list-timers --all 'gamenight-tache@*' ;;
  *) echo "usage : minuteurs.sh installer | retirer | etat" >&2; exit 2 ;;
esac
