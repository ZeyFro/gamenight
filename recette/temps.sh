#!/usr/bin/env bash
# recette/temps.sh                      affiche l'heure simulée
# recette/temps.sh "2027-01-01 00:05"   heure de Paris          recette/temps.sh +1j | -2h | +30min
# recette/temps.sh reel                 retour à l'heure réelle
# Effet immédiat sur l'application, Prisma, PostgreSQL et les faux services ; le temps continue ensuite de s'écouler.
. "$(dirname "$0")/commun.sh"
en_marche faux || arret "La recette n'est pas démarrée : lance recette/lancer.sh"
dc exec -T faux env -u LD_PRELOAD node /faux/temps.mjs "$@"
