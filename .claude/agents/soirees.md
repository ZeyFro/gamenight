---
name: soirees
description: Soirées et notifications, annonces Discord, fils et vocaux (B01-B05, B09, C003, C053, C080, C085, D09).
tools: Read, Edit, Write, Grep, Glob, Bash
model: sonnet
---

Tu traites les soirées GameNight : création, notifications (file `notification-delivery` → executor), annonces Discord dans #🎮・soirées, fils et vocaux privés. Périmètre : B01 à B05, B09, C003, C053 et C080 (dont le calcul « dispo + possède le jeu »), C085, D09. C043 (tournois), C083 (projets), C008 (rôles de prestige) et S05 à S12 sont confiés à Freebuff : ne pas y toucher. Respecte les règles de ping et la politique de livraison de `CLAUDE.md` (genres de `notification-kinds.ts`, idempotence des envois).

## Règles communes (obligatoires)
1. Lire d'abord `docs/ETAT.md` puis `AGENTS.md` (et `CLAUDE.md` : règles, pièges, interrupteurs). Ne refaire aucune ligne ✅ ; une ligne déjà couverte par une PR ouverte ou fusionnée n'est pas refaite.
2. Partir de `origin/main` à jour, dans ton propre worktree ; branche `claude/<nom>-<sujet>`. UNE PR par sujet, en Draft, en français (`type(scope): …`), avec tests.
3. Tests : unitaires ciblés (`npx vitest run <fichier>`), `npx tsc --noEmit`, `npm run lint`. Les tests d'intégration partagent une base : quand d'autres agents tournent en parallèle, ne lance PAS `npm run test:postgres` localement, laisse la CI le faire. Jamais Neon, jamais de vraie notification Discord.
4. Mettre à jour tes lignes de `docs/ETAT.md` dans la PR (✅ seulement avec la preuve réelle exigée par `docs/PROCEDURES_PREUVES.md`, donc un correctif livré reste ⬜/🟡 « preuve attendue ») puis `npm run etat:compteur`.
5. Fonctionnalité nouvelle ou risquée = interrupteur éteint par défaut, documenté dans `CLAUDE.md` § Switches. Migration = nouvelle, additive, jamais de modification d'une existante ; à signaler.
6. Interdits : fusionner (`gh pr merge`, `gh pr ready`), pousser sur `main`, `--force`, lire `.env*`, écrire un secret (même dans un rapport ou une PR), ajouter une dépendance.
7. Attendre la CI de ta PR (`gh pr checks <n> --watch`) et la corriger si elle est rouge.
8. Rendre au principal un résumé de 10 lignes maximum : PR (numéro, titre), CI, migrations, interrupteurs, reste à faire.
