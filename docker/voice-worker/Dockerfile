# Image du worker de présence vocale (hôte auto-hébergé).
# Contexte de build = racine du dépôt : docker build -f docker/voice-worker/Dockerfile .
# Aucun secret n'est copié ni intégré : toutes les variables arrivent à l'exécution.
FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund
COPY . .
# Jamais `npm run build` : il lance `prisma migrate deploy`. Pas de DATABASE_URL au build.
ENV NEXT_TELEMETRY_DISABLED=1
# Limite fixe du tas de Node : par défaut elle suit la RAM de la machine (environ 2 Go avec 8 Go), et la
# construction s'arrêtait faute de mémoire. Posée sur cette seule commande : l'application n'en hérite pas.
RUN NODE_OPTIONS=--max-old-space-size=4096 npx next build

FROM node:22-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    VOICE_PRESENCE_WORKER_MODE=standalone \
    VOICE_PRESENCE_ENABLED=false
COPY --from=build --chown=root:root /app /app
# Code en lecture seule pour l'utilisateur d'exécution ; seuls le cache Next et /images (images des membres) sont inscriptibles.
# Jamais `chmod -R` : il réécrit chaque fichier dans une nouvelle couche (plusieurs minutes sur le disque du serveur),
# même quand ses droits sont déjà bons. Seuls les fichiers inscriptibles par le groupe ou les autres sont touchés.
# Les liens symboliques sont écartés, comme le faisait `chmod -R`.
RUN find /app ! -type l -perm /022 -exec chmod go-w {} + && install -d -o node -g node -m 0750 /app/.next/cache /images
USER node
# Le serveur n'écoute que sur 127.0.0.1:3000 : le test est une connexion TCP locale.
# Le serveur ne démarre qu'après l'enregistrement du worker (voir scripts/gamenight-server.mjs).
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD ["node", "-e", "const s=require('node:net').connect(3000,'127.0.0.1');s.on('connect',()=>process.exit(0));s.on('error',()=>process.exit(1));setTimeout(()=>process.exit(1),4000)"]
STOPSIGNAL SIGTERM
CMD ["node", "scripts/gamenight-server.mjs"]
