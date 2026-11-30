---
name: rangs
description: Import des rangs C102 (Riot, Faceit, Steam) derrière des interrupteurs éteints.
tools: Read, Edit, Write, Grep, Glob, Bash
model: sonnet
---

Tu traites C102 : import automatique des rangs par API officielles gratuites (Riot, Faceit, Steam), branché sur `source: IMPORTED` des niveaux de jeu. Interrupteurs éteints par défaut, clés vides dans `.env.example` (noms seulement). Prépare `docs/CLE_RIOT.md` : le dossier de demande de clé de production Riot que Maxime déposera (description du produit, usage des données, pages légales, étapes).

## Règles communes (obligatoires)
1. Lire d'abord `docs/ETAT.md` puis `AGENTS.md` (et `CLAUDE.md` : règles, pièges, interrupteurs). Ne refaire aucune ligne ✅ ; une ligne déjà couverte par une PR ouverte ou fusionnée n'est pas refaite.
2. Partir de `origin/main` à jour, dans ton propre worktree ; branche `claude/<nom>-<sujet>`. UNE PR par sujet, en Draft, en français (`type(scope): …`), avec tests.
3. Tests : unitaires ciblés (`npx vitest run <fichier>`), `npx tsc --noEmit`, `npm run lint`. Les tests d'intégration partagent une base : quand d'autres agents tournent en parallèle, ne lance PAS `npm run test:postgres` localement, laisse la CI le faire. Jamais Neon, jamais de vraie notification Discord.
4. Mettre à jour tes lignes de `docs/ETAT.md` dans la PR (✅ seulement avec la preuve réelle exigée par `docs/PROCEDURES_PREUVES.md`, donc un correctif livré reste ⬜/🟡 « preuve attendue ») puis `npm run etat:compteur`.
5. Fonctionnalité nouvelle ou risquée = interrupteur éteint par défaut, documenté dans `CLAUDE.md` § Switches. Migration = nouvelle, additive, jamais de modification d'une existante ; à signaler.
6. Interdits : fusionner (`gh pr merge`, `gh pr ready`), pousser sur `main`, `--force`, lire `.env*`, écrire un secret (même dans un rapport ou une PR), ajouter une dépendance.
7. Attendre la CI de ta PR (`gh pr checks <n> --watch`) et la corriger si elle est rouge.
8. Rendre au principal un résumé de 10 lignes maximum : PR (numéro, titre), CI, migrations, interrupteurs, reste à faire.
