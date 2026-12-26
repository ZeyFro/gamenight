#!/usr/bin/env bash
# Une seule fois par volume : autorité de certification locale et certificat des faux services, horloge à zéro.
# Rien n'est commité ; tout disparaît avec le volume (`recette/arreter.sh --tout`).
set -euo pipefail
[ -s /temps/decalage ] || head -c 8 /dev/zero > /temps/decalage
chmod 644 /temps/decalage
if [ -s /secrets/serveur.crt ] && [ "$(cat /secrets/hotes 2>/dev/null)" = "$HOTES" ]; then exit 0; fi
cd /secrets
# Certificats valables de 2000 à 2099, pour que le temps simulé puisse aussi reculer : openssl est lancé « en 2000 ».
perl -e 'print pack("q", 946684800 - time())' > /tmp/an2000
export LD_PRELOAD=/usr/local/lib/gn-temps.so GN_TEMPS_FICHIER=/tmp/an2000
openssl req -x509 -newkey rsa:2048 -nodes -days 36000 -subj "/CN=GameNight recette (autorite locale)" -keyout ca.cle -out ca.crt 2>/dev/null
openssl req -newkey rsa:2048 -nodes -subj "/CN=faux.recette.test" -keyout serveur.cle -out serveur.csr 2>/dev/null
printf 'subjectAltName=%s\nbasicConstraints=CA:FALSE\n' "$(printf 'DNS:%s,' $HOTES | sed 's/,$//')" > san
openssl x509 -req -in serveur.csr -CA ca.crt -CAkey ca.cle -CAcreateserial -days 36000 -extfile san -out serveur.crt 2>/dev/null
chmod 644 ca.crt serveur.crt
printf '%s' "$HOTES" > hotes
echo "Autorité locale créée pour : $HOTES"
