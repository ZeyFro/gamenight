# GameNight × The Tower

Application privée de soirées jeux, en français, pensée mobile d'abord. Un groupe y organise ses
soirées (disponibilités, jeux, sessions, tournois), y tient ses profils et sa progression, et pilote
l'espace Discord **The Tower** : annonces, rappels, défis, rôles, espaces d'équipe.

Le dépôt contient l'application web **et** le bot Discord. Une fonction présente dans le code n'est
pas forcément active sur un déploiement : les interrupteurs sont éteints par défaut, et l'état réel
de chaque élément est tenu dans **[docs/ETAT.md](docs/ETAT.md)** — la seule source de vérité.

## Ce que fait l'application

- **Soirées** : disponibilités récurrentes, propositions de jeux et votes, calendrier, rappels, historique, galerie.
- **The Tower** : défis solo et d'équipe, saisons, grades, palmarès, progression et récompenses.
- **Tournois et équipes** : inscriptions, brackets, poules, confirmation des résultats, candidatures, espaces Discord privés.
- **Profils** : Potes (amis), préférences, niveau par jeu, personnalisation décorative, XP, badges, classements.
- **Discord** : commandes, boutons, fils de soirée, notifications ciblées (MP et salons), configuration par serveur.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Prisma 6 · PostgreSQL (adaptateur
Neon au déploiement) · Auth.js v5 avec OAuth Discord · Vitest · Vercel.

## Démarrage local

Prérequis : Node.js 22, PostgreSQL 16 local. Jamais la base de Production, jamais Neon en local.
La procédure complète (`.env`, migrations, base de test séparée, OAuth) est dans
**[docs/DEVELOPPEMENT_LOCAL.md](docs/DEVELOPPEMENT_LOCAL.md)**.

    npm ci
    npx prisma migrate deploy   # sur DATABASE_URL : vérifier qu'elle désigne bien ta base locale
    npm run dev

`npm run build` lance seulement `prisma generate` puis `next build` : aucun build n'applique de
migration, ni en Preview ni en Production.

## Tests

    npx vitest run <fichier>     # tests unitaires ciblés
    npm run lint                 # ESLint
    npx tsc --noEmit             # typage
    npm run test:postgres        # intégration, base jetable locale uniquement

## Documentation

**[docs/README.md](docs/README.md)** est l'index : quel fichier, pour quoi, pour qui, et s'il fait
autorité. Le point d'entrée des agents reste [docs/ETAT.md](docs/ETAT.md).

Quelques raccourcis : [développement local](docs/DEVELOPPEMENT_LOCAL.md) ·
[migrations](docs/MIGRATIONS.md) · [routes cron](docs/CRONS.md) · [sécurité](docs/SECURITE.md) ·
[allumage des interrupteurs](docs/ALLUMAGES.md) · [archives](docs/archive/README.md).
