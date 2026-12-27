#!/usr/bin/env bash
# recette/lancer.sh [rien|prod|tout] [--lecture-seule] [--reconstruire] [NOM=valeur …]
#   rien  tous les interrupteurs éteints      prod  comme en Production (défaut)      tout  tout allumé
#   NOM=valeur : réglage ajouté ou forcé, ex. RETENTION_CLEANUP_MODE=execute CARD_TRADES_ENABLED=false
# GN_CODE=/chemin/checkout : code à tester (défaut : ce dépôt). Changer d'état ne reconstruit rien.
. "$(dirname "$0")/commun.sh"

ETAT=prod LECTURE= RECONSTRUIRE= PLUS=()
for a in "$@"; do
  case $a in
    rien | prod | tout) ETAT=$a ;;
    --lecture-seule) LECTURE=1 ;;
    --reconstruire) RECONSTRUIRE=1 ;;
    [A-Z]*=*) PLUS+=("$a") ;;
    *) arret "Argument inconnu : $a (rien, prod, tout, --lecture-seule, --reconstruire, NOM=valeur)" ;;
  esac
done
docker info >/dev/null 2>&1 || arret "Docker ne répond pas : ouvre Docker Desktop (ou démarre le service docker), puis relance."
[ -f "$GN_CODE/src/lib/prisma.ts" ] || arret "GN_CODE=$GN_CODE n'est pas un dossier GameNight."

# --- Images : reconstruites seulement si le code testé a changé.
construire() { # cible, options…
  local cible=$1; shift
  # shellcheck disable=SC2086 # GN_DOCKER_ARGS contient volontairement plusieurs options
  docker build -q -f "$RECETTE/docker/Dockerfile" --build-context "recette=$RECETTE" ${GN_DOCKER_ARGS:-} \
    --target "$cible" -t "gn-recette-$cible:local" "$@" >/dev/null
}
empreinte_de() { docker image inspect -f '{{index .Config.Labels "gn.empreinte"}}' "$1" 2>/dev/null || true; }
OUTILS=$(cat "$RECETTE/docker/temps.c" "$RECETTE/docker/Dockerfile" | git hash-object --stdin)
CODE=$(git -C "$GN_CODE" rev-parse HEAD 2>/dev/null || echo sans-git)
MODIFS=$({ git -C "$GN_CODE" diff HEAD -- . ':!recette' ':!docs'; git -C "$GN_CODE" ls-files -o --exclude-standard -- src prisma public scripts data; } 2>/dev/null | git hash-object --stdin)
for cible in base faux; do
  if [ "$(empreinte_de gn-recette-$cible:local)" != "$OUTILS" ]; then
    dire "Construction de l'image $cible"
    construire $cible --label "gn.empreinte=$OUTILS" "$RECETTE/appli"
  fi
done
if [ -n "$RECONSTRUIRE" ] || [ "$(empreinte_de gn-recette-appli:local)" != "$OUTILS-$CODE-$MODIFS" ]; then
  LIBRE=$(($(df -Pk "$RECETTE" | awk 'NR==2 {print $4}') / 1048576))
  [ "$LIBRE" -ge 4 ] || arret "Il reste $LIBRE Go de disque ; il en faut au moins 4 pour construire. Libère de la place (docker builder prune)."
  dire "Construction de l'application (${CODE:0:8}, $GN_CODE) : 3 à 10 minutes"
  construire appli --label "gn.empreinte=$OUTILS-$CODE-$MODIFS" --label "gn.code=$CODE" "$GN_CODE"
  docker image prune -f --filter label=gn.code >/dev/null # anciennes images de l'application de recette seulement
fi

# --- Interrupteurs
nettoyer() { sed 's/#.*//; s/[[:space:]]//g; /^$/d' "$1"; }
{
  case $ETAT in
    prod) nettoyer "$RECETTE/interrupteurs/prod.txt" ;;
    tout)
      { nettoyer "$RECETTE/interrupteurs/prod.txt"
        grep -rhoE --include='*.ts' --include='*.tsx' --exclude='*.test.*' '\b[A-Z][A-Z0-9]+(_[A-Z0-9]+)*_ENABLED\b' "$GN_CODE/src"
      } | sort -u | grep -vxF -f <(nettoyer "$RECETTE/interrupteurs/jamais.txt") ;;
  esac | sed 's/$/=true/'
  [ -z "$LECTURE" ] || echo READ_ONLY_MODE=true
  [ ${#PLUS[@]} -eq 0 ] || printf '%s\n' "${PLUS[@]}"
} > "$RECETTE/.etat/interrupteurs.txt"
dire "État « $ETAT »${LECTURE:+, lecture seule} : $(grep -c '_ENABLED=true$' "$RECETTE/.etat/interrupteurs.txt" || true) interrupteurs allumés"

# --- Démarrage
dc up -d --wait base faux relais
if [ -z "$(sql -c "select to_regclass('public._prisma_migrations')")" ]; then
  "$RECETTE/remise-a-zero.sh"
fi
dc up -d --wait appli || { dc logs --tail 40 appli; arret "L'application n'a pas démarré (journal ci-dessus)."; }

cat <<FIN

✓ Prêt.
  Application     http://localhost:$GN_PORT
  Base            postgresql://recette:recette@127.0.0.1:$GN_PORT_BASE/gamenight_recette
  Faux services   $FAUX/__journal   (certificats : https sur 127.0.0.1:$GN_PORT_FAUX_TLS)
  Heure simulée   $("$RECETTE/temps.sh")
FIN
