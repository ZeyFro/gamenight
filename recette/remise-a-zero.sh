#!/usr/bin/env bash
# recette/remise-a-zero.sh : base recréée, migrations, jeu de données, faux services vidés. L'heure simulée est gardée.
# Le semeur (recette/donnees/semer.mjs, facultatif) tourne dans l'image de l'application : même client Prisma que le
# code testé, même heure simulée, et DATABASE_URL en 127.0.0.1:55600. GN_SEMEUR=hote le lance avec le Node de la machine.
. "$(dirname "$0")/commun.sh"
en_marche base && en_marche faux || arret "La recette n'est pas démarrée : lance recette/lancer.sh"
APPLI_ALLUMEE=; en_marche appli && APPLI_ALLUMEE=1
[ -z "$APPLI_ALLUMEE" ] || dc stop appli
dire "Base recréée"
BASE=postgres sql -c 'drop database if exists gamenight_recette with (force)' -c 'create database gamenight_recette'
curl -fsS -X DELETE "$FAUX/__etat" >/dev/null
dire "Migrations"
if [ ! -f "$RECETTE/donnees/semer.mjs" ]; then
  dc run --rm -T --no-deps appli bash /recette/demarrer.sh migrer | tail -n 2
  echo "Pas de jeu de données (recette/donnees/semer.mjs absent) : base vide."
elif [ "${GN_SEMEUR:-}" = hote ]; then
  dc run --rm -T --no-deps appli bash /recette/demarrer.sh migrer | tail -n 2
  URL=postgresql://recette:recette@127.0.0.1:$GN_PORT_BASE/gamenight_recette
  DATABASE_URL=$URL TEST_DATABASE_URL=$URL FAUX_URL=$FAUX node "$RECETTE/donnees/semer.mjs"
else
  dc run --rm -T --no-deps appli bash /recette/demarrer.sh semer | tail -n 25
fi
curl -fsS -X DELETE "$FAUX/__journal" >/dev/null
[ -z "$APPLI_ALLUMEE" ] || dc up -d --wait appli
dire "Données remises à zéro"
