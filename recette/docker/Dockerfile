# Images de la recette. Contexte = le code à tester (GN_CODE), jamais ce dossier :
#   docker build -f recette/docker/Dockerfile --build-context recette=recette --target appli <code>
# Aucun secret ni vrai réglage : tout arrive à l'exécution (recette/compose.yaml).

# Autorité de certification de la CONSTRUCTION, vide par défaut. Derrière un proxy d'entreprise :
#   GN_DOCKER_ARGS="--build-context ca=/dossier/avec/ca-bundle.crt" (voir recette/README.md).
FROM scratch AS ca

FROM node:22-bookworm AS temps
COPY --from=recette docker/temps.c /tmp/temps.c
RUN gcc -O2 -Wall -Werror -Wno-nonnull-compare -shared -fPIC -o /gn-temps.so /tmp/temps.c -ldl

FROM postgres:18-bookworm AS base
COPY --from=temps /gn-temps.so /usr/local/lib/gn-temps.so

FROM node:22-bookworm-slim AS faux
COPY --from=temps /gn-temps.so /usr/local/lib/gn-temps.so

FROM node:22-bookworm AS construction
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN --mount=type=bind,from=ca,target=/ca \
    if [ -f /ca/ca-bundle.crt ]; then export NODE_EXTRA_CA_CERTS=/ca/ca-bundle.crt; fi; \
    npm ci --no-audit --no-fund && npm cache clean --force 2>/dev/null
COPY . .
# Mêmes étapes que `npm run build` sans la garde des migrations de Vercel (il n'y a pas de base pendant la construction).
# Seule valeur figée dans le code envoyé au navigateur : l'identifiant public de l'application Discord, fictif.
RUN --mount=type=bind,from=ca,target=/ca \
    if [ -f /ca/ca-bundle.crt ]; then export NODE_EXTRA_CA_CERTS=/ca/ca-bundle.crt; fi; \
    NEXT_PUBLIC_DISCORD_ACTIVITY_CLIENT_ID=900000000000000100 NODE_OPTIONS=--max-old-space-size=4096 npx next build \
    && rm -r .next/cache \
    && npm prune --omit=dev --no-audit --no-fund --ignore-scripts \
    && find node_modules -maxdepth 2 -name '*musl*' -exec rm -r {} + \
    && find node_modules -name '*.map' -type f -delete \
    && test -d node_modules/.prisma/client && test -f node_modules/prisma/build/index.js

FROM node:22-bookworm-slim AS appli
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1
# Prisma a besoin d'OpenSSL ; l'image légère ne l'a pas. Copié de l'image complète : aucun dépôt apt à joindre.
COPY --from=construction /usr/bin/openssl /usr/bin/openssl
COPY --from=construction /usr/lib/ssl /usr/lib/ssl
COPY --from=construction /etc/ssl /etc/ssl
RUN --mount=type=bind,from=construction,target=/c cp -a /c/usr/lib/*-linux-gnu/libssl.so.3 /c/usr/lib/*-linux-gnu/libcrypto.so.3 "$(dirname "$(find /usr/lib -name 'libstdc++.so.6' | head -n1)")/"
COPY --from=temps /gn-temps.so /usr/local/lib/gn-temps.so
COPY --from=construction /app /app
RUN install -d -o node -g node .next/cache recette/donnees
USER node
CMD ["bash", "/recette/demarrer.sh"]
