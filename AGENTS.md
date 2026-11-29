# AGENTS.md

## RÈGLE COMMUNE À TOUS LES AGENTS (Claude Code, Codex, ChatGPT, IA locales)
Source de vérité de l'avancement : [docs/ETAT.md](docs/ETAT.md) (une ligne par élément, compteur vérifié par la CI : `npm run etat:compteur`).
1. Lire docs/ETAT.md avant toute action.
2. Ne jamais refaire une ligne ✅.
3. ✅ seulement si le résultat attendu de docs/PROCEDURES_PREUVES.md est observé en entier, avec date, compte et preuve.
4. Finir CHAQUE session par la mise à jour de docs/ETAT.md ; un agent sans accès en écriture termine par un « BLOC ETAT » (lignes prêtes à coller) que ChatGPT pousse tel quel.
5. Toute nouvelle découverte (bug, constat) = nouvelle ligne.

## Contexte du projet (6 lignes)
- GameNight est l'application centrale de soirées, profils, équipes et progression de The Tower 2.0.
- Le dépôt est `ZeyFro/gamenight`; l'application utilise Next.js, TypeScript, Prisma et PostgreSQL/Neon.
- Discord est l'espace communautaire ; Vercel héberge l'application.
- Le cahier canonique est `docs/CAHIER_DES_CHARGES.md`; les décisions ultérieures approuvées peuvent le préciser.
- Une fonction n'est « terminée » qu'avec une preuve de son fonctionnement réel, distincte des tests et du déploiement.
- Les données de Production ne servent jamais aux tests.

## Boucle de travail
Après chaque PR ouverte, passe immédiatement à la première tâche suivante non bloquée, sans attendre une autorisation. Utilise des PR empilées : la PR suivante part de la branche de la précédente tant que celle-ci n'est pas fusionnée. Une PR traite un seul sujet ; réutilise les PR #325 et #329 au lieu de recréer leur travail. Les opérations sensibles doivent être idempotentes.

## Seuls cas d'arrêt
Arrête-toi et demande une décision uniquement si :
1. la tâche dépend d'un point encore ouvert dans « Décisions encore ouvertes » (§26) du cahier ;
2. elle implique une action manuelle sur la base de Production (une migration dans une PR n'est plus un cas d'arrêt : elle est appliquée automatiquement après fusion, voir `docs/MIGRATIONS.md`) ;
3. elle implique une modification de permissions ou la suppression d'un rôle Discord ;
4. les tests restent en échec après deux tentatives de correction ;
5. la demande contredit le cahier des charges.
Une décision §26 déjà tranchée par une décision ultérieure approuvée n'est plus bloquante ; cite cette décision dans la PR.

## Qualité et commandes
- Vérifie les instructions locales et l'état de la branche avant de modifier ; ne pousse jamais directement sur `main` et ne force-push jamais.
- Préfère les tests ciblés suffisants ; ne lance pas toute la suite si les fichiers touchés ont une couverture ciblée suffisante.
- Commandes usuelles : `npm run lint -- <fichiers>`, `npx tsc --noEmit`, `npx vitest run <fichier-de-test>`, `git diff --check`.
- Pour un changement dépendant de PostgreSQL, utilise uniquement une base jetable locale : `npm run test:postgres` quand le test ciblé ne suffit pas.
- Documente les preuves et limites ; ne présente jamais un plan, un test isolé ou une CI verte comme une validation réelle de Production ou de Discord.

## Poste de travail
Maxime travaille sur trois PC : PC fixe, Portable 1 et Portable 2. Le nom du poste et ses chemins sont indiqués dans `~/.codex/AGENTS.md`, bloc « Machine actuelle ». Consulte ce bloc dans l'environnement local concerné ; ne mets jamais de chemin absolu en dur dans le code ou la documentation du dépôt.

## Règles permanentes (Maxime, 2026-11-17)
- Le poste de travail de référence est le PC fixe ; les autres machines ne servent pas aux missions GameNight.
- Avant de développer, récupérer le contexte nécessaire seulement : `AGENTS.md`, `docs/CAHIER_DES_CHARGES.md`, les notes `docs/obsidian/` concernées et la base commune (hors dépôt). Pas de relecture intégrale de la documentation.
- Après chaque fonctionnalité : mettre à jour les notes Obsidian concernées, puis pousser sur la branche d'agent autorisée. Jamais sur `main`.
- Avant d'intégrer le travail d'un autre agent, vérifier son diff et ses modifications réelles ; ne jamais fusionner ou reprendre à l'aveugle.
- GitHub porte le code versionné ; Obsidian et la base commune portent les décisions, le contexte et le suivi. Ne pas créer de système documentaire parallèle.
