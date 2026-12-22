# Recette automatisée navigateur (Playwright)

Suite fonctionnelle exécutée dans un **environnement entièrement isolé** :
PostgreSQL jetable (service GitHub Actions), utilisateurs `e2e-*` qui n'existent
pas sur le serveur Discord, sessions Auth.js signées avec un `AUTH_SECRET`
de test, `DISCORD_*` absent (aucun message réel).

Un test vert ici ne prouve **jamais** une recette en Production ni un envoi
Discord réel : il prouve que le code se comporte comme attendu sur des données
contrôlées.

## Exécution

```bash
npx prisma migrate deploy                 # base jetable (DATABASE_URL locale)
npm run recette:seed                      # données de test idempotentes
npx playwright install --with-deps chromium
npm run recette:e2e                       # ou : npx playwright test --project=desktop
```

Le workflow `.github/workflows/recette-e2e.yml` fait exactement cela sur
**`ubuntu-24.04`** (Playwright 1.56 refuse Ubuntu 26.04, l'image actuelle de
`ubuntu-latest` : « Playwright does not support chromium on ubuntu26.04-x64 »),
avec `postgres:16` en service et publication des rapports (`recette/junit.xml`,
`recette/html`, `test-results`) en artifact. Les contrôles `verify`, `immutable`
et `CI` restent, eux, sur `ubuntu-latest`.

`next start` impose `NODE_ENV=production` : le client Prisma ne bascule sur le
PostgreSQL local que si `RECETTE_E2E=true` **et** que l'URL est locale
(`src/lib/prisma.ts`, verrouillé par `src/lib/prisma.test.ts`). Sans cette
dérogation, il utilise Neon — jamais la base de test. La communauté de recette
active `communityTeamsEnabled`, sinon `/equipes` reste fermée.

`webServer` construit et démarre l'application (`next build` + `next start`)
si `RECETTE_BASE_URL` n'est pas fourni. `npm run recette:e2e:list` liste les
tests compilés sans navigateur.

## Sessions de test (aucun OAuth)

`e2e/support/auth.ts` forge un cookie `authjs.session-token` avec
`next-auth/jwt` et le secret de l'environnement isolé : c'est une vraie session
Auth.js, illisible en Production (secret différent, jamais dans le dépôt).

| Utilisateur | Rôle | Communauté |
| --- | --- | --- |
| `e2e-zeyfro` | ADMIN (via `ADMIN_DISCORD_IDS`) | Serveur Recette |
| `e2e-melah` | MEMBER | Serveur Recette |
| `e2e-pote` | MEMBER | Serveur Recette |
| `e2e-outsider` | MEMBER | Serveur Voisin (isolation) |

## Cartes et missions

`TCG_ENABLED`, `TCG_USAGES_ENABLED` et `MISSIONS_ENABLED` sont allumés par `playwright.config.ts`, seulement pour l'application
qu'il lance. Avec `RECETTE_BASE_URL`, les allumer soi-même.

- Le catalogue (`support/cartes-catalogue.mjs`) rend le tirage sans effet : une seule carte peut sortir d'un booster.
- La fixture `cardsMember` (`support/cartes.ts`) crée un membre neuf par test et le supprime : relances et répétitions
  (`--repeat-each`) repartent du même point, sans refaire le seed.
- La carte à fabriquer est activée en base après l'ouverture : active plus tôt, elle pourrait sortir du booster.
- Limite : un test qui chevauche minuit (Paris) échoue, la mission du jour et son coffre changent à cette heure.

## Couverture et limites

| Scénario demandé | Test | Nature |
| --- | --- | --- |
| Authentification, redirection des visiteurs | `01-auth.spec.ts` (5 routes) | réel navigateur |
| Accès admin / refus non-admin | `01-auth.spec.ts` | réel navigateur (proxy + page) |
| Isolation des communautés | `01-auth.spec.ts`, `02-soirees.spec.ts` | réel navigateur |
| Soirées : liste, détail, 404 | `02-soirees.spec.ts` | réel navigateur |
| Soirées : création → modification → annulation → suppression | Vitest : `session-lifecycle.*.test.ts`, `session-lifecycle.delete.integration.test.ts` (Postgres réel) | actions serveur, pas de clic UI |
| Équipes : rejoindre / quitter | `03-equipes.spec.ts` | réel navigateur |
| The Tower, classement, notifications, projets, tournois | `04-pages.spec.ts` | réel navigateur (rendu, pas d'écriture) |
| 404 et erreurs serveur | `02-soirees.spec.ts`, `04-pages.spec.ts` | réel navigateur |
| Interface mobile (débordement, pages) | `05-mobile.spec.ts` (projet `mobile`, Chromium) | réel navigateur |
| Cartes et missions : gagner (achat avec l'XP), ouvrir, album, recycler, fabriquer, mission, coffre du jour | `07-cartes-missions.spec.ts` | réel navigateur, vraies actions, état relu en base |
| Cartes et missions à 390 px | `08-cartes-mobile.spec.ts` (projet `mobile`) | réel navigateur |
| Commandes Discord `/aide` … `/role` | Vitest (`discord-*.test.ts`, manifest) | simulation, aucun réseau |
| `/projet liste` → « Équipes qui recrutent » | Vitest `discord-project-command.test.ts` | simulation |

## Ce qui reste impossible ici

- Potes et favoris : la fonctionnalité vit dans la PR #772, bloquée par
  l'autorisation de migration Production. Les tests seront ajoutés avec elle.
- OAuth Discord réel, consentement/refus, rôles Discord, cotisations booster,
  vocal T-30, cartes Discord : nécessitent les comptes et le serveur réels.
- Captures Production : un test simulé ne remplace pas une preuve datée.
