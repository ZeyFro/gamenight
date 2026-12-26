# AGENTS.md — comment travailler sur GameNight

## Ordre de lecture (unique, ne pas l'inverser)
1. **[docs/ETAT.md](docs/ETAT.md)** — où en est le projet, une ligne par élément, compteur vérifié par la CI.
2. **ce fichier** — la règle commune, les commandes, les interdits.
3. **Le reste seulement si la ligne d'ETAT l'exige** : [docs/ALLUMAGES.md](docs/ALLUMAGES.md) pour un
   interrupteur, [docs/PROCEDURES_PREUVES.md](docs/PROCEDURES_PREUVES.md) pour clôturer, le guide de la
   fonction concernée, [docs/journal/](docs/journal/) pour un fait passé. Pas de relecture intégrale.

## RÈGLE COMMUNE À TOUS LES AGENTS (Claude Code, Codex, ChatGPT, Freebuff, IA locales)
Source de vérité de l'avancement : [docs/ETAT.md](docs/ETAT.md) — les lignes ✅ sont dans
[docs/ETAT_VERT.md](docs/ETAT_VERT.md), comptées ensemble par `npm run etat:compteur`.
1. Lire docs/ETAT.md avant toute action.
2. Ne jamais refaire une ligne ✅.
3. ✅ seulement si le résultat attendu de docs/PROCEDURES_PREUVES.md est observé **en entier**, avec date, compte et preuve.
4. Finir CHAQUE session par la mise à jour de docs/ETAT.md (ligne déplacée dans ETAT_VERT.md si elle devient verte) ;
   un agent sans accès en écriture termine par un « BLOC ETAT » que ChatGPT pousse tel quel.
5. Toute nouvelle découverte (bug, constat) = nouvelle ligne.

## Contexte du projet
- GameNight est l'application de soirées jeux, profils, équipes et progression de The Tower 2.0 (français, mobile d'abord).
- Dépôt `ZeyFro/gamenight` ; Next.js 16 (App Router), React 19, TypeScript, Prisma 6, PostgreSQL/Neon ; Auth.js v5 (Discord OAuth) ; Vercel ; Vitest.
- Discord est l'espace communautaire, Vercel héberge l'application. Le cahier canonique est `docs/CAHIER_DES_CHARGES.md`.
- Une fonction n'est « terminée » qu'avec une preuve de son fonctionnement réel, distincte des tests et du déploiement.
- Les données de Production ne servent jamais aux tests.

## Boucle de travail
Après chaque PR ouverte, passe à la première tâche suivante non bloquée. PR empilées si besoin, **une PR = un sujet**.
Les opérations sensibles doivent être idempotentes.

## Seuls cas d'arrêt
1. Point encore ouvert dans « Décisions encore ouvertes » (§26) du cahier — sauf décision ultérieure approuvée, alors citée dans la PR.
2. Action manuelle sur la base de Production (une migration dans une PR s'applique automatiquement après fusion : `docs/MIGRATIONS.md`).
3. Modification de permissions ou suppression d'un rôle Discord.
4. Tests encore en échec après deux tentatives de correction.
5. Demande qui contredit le cahier des charges.

## Commandes
- `npm run lint -- <fichiers>` · `npx tsc --noEmit` · `npx next build` (`npm run build` = `prisma generate` + `next build`, aucune migration au build).
- `npx vitest run <fichier>` : tests unitaires ciblés ; `npm run test:postgres` : intégration, base **jetable locale** uniquement.
- `npm run etat:compteur -- --check` : vérifie le compteur d'ETAT.md (lit ETAT.md + ETAT_VERT.md).
- `git diff --check`. Vérifie les instructions locales et l'état de la branche avant de modifier.
- Pas de `.env` dans le dépôt (seulement `.env.example`), pas de python (node).

## Interdits
- Jamais de push direct sur `main`, jamais de force-push ; commits et PR en français, style `type(scope): …`.
- Jamais la base Neon en test ni en local (uniquement `TEST_DATABASE_URL`) ; jamais de vraie notification Discord depuis un test.
- Jamais modifier une migration Prisma existante : en créer une nouvelle, additive.
- Aucune nouvelle dépendance sans demander ; pas de refactor large ; pas de `try/catch` silencieux.
- Ne jamais présenter un plan, un test isolé ou une CI verte comme une validation réelle de Production ou de Discord.
- Test « skipped » : à signaler explicitement, jamais présenté comme passé.
- Ne pas créer de système documentaire parallèle : GitHub porte le code, ETAT.md l'avancement.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
