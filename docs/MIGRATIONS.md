# Migrations Prisma — méthode standard

Décision du propriétaire du 17 novembre 2026. Elle remplace le circuit « Neon Test puis Production avec accords séparés ».

## Cycle

1. **PR** : la migration (additive, nouveau dossier, jamais de modification d'une migration existante) est proposée en PR Draft.
2. **CI** : `verify` passe (Postgres jetable, jamais Neon).
3. **Fusion = accord** : la fusion dans `main` vaut accord du propriétaire pour la migration.
4. **Application automatique** : le workflow `.github/workflows/migrate-production.yml` se déclenche sur un push dans `main` touchant `prisma/migrations/**` ou `prisma/schema.prisma` (ou à la main via `workflow_dispatch`). Il écrit l'heure UTC avant migration dans le résumé du job (point de restauration Neon), affiche `prisma migrate status`, applique `prisma migrate deploy`, puis affiche l'état final.

Le build Vercel ne migre jamais (`npm run build` = `prisma generate` + `next build`).

## Configuration (action manuelle du propriétaire)

- Créer l'environnement GitHub `production-migrations`.
- Y ajouter le secret `PRODUCTION_MIGRATION_DATABASE_URL` : URL **directe** Neon Production, sans `-pooler`.
- Le workflow refuse de tourner si le secret est absent ou si l'URL contient `-pooler`. Jamais de secret dans les journaux, le chat ou le dépôt.

## Retour arrière

- Prisma n'annule pas une migration. Restaurer Neon à l'heure UTC notée dans le résumé du job (restauration instantanée de la branche `production`), puis corriger par une nouvelle migration additive.
- Une migration déjà appliquée n'est jamais modifiée : on en crée une nouvelle.

## Ordre des PR en attente

#370 → #406 → #325 seule → #407 / #408 / #416.

#325 est fusionnée seule (ses migrations XP/vocal sont distinctes) ; ensuite seulement #407, #408 et #416. Fusionner une PR à la fois et attendre le workflow vert avant la suivante.

## Garde-fous et risques (relevé du 17 novembre 2026)

### Ce que le workflow garantit
- Seul un push sur `main` ou un lancement manuel **depuis `main`** atteint le secret : le job est gardé par `github.ref == 'refs/heads/main'`.
- Une seule exécution à la fois (`concurrency: migrate-production`, sans annulation) : deux fusions rapprochées sont sérialisées, jamais simultanées. Tout workflow de cette file porte `queue: max` : sans lui, GitHub ne garde qu’un run en attente par groupe et un nouveau lancement annulerait la migration qui attend (#1091).
- L'environnement `production-migrations` n'exige aucun relecteur (décision du propriétaire, constatée le 23/11/2026 sur les runs de #525 à #527 : aucune approbation, environ 1 minute) : la migration s'applique automatiquement à la fusion dans `main`. Le contrôle humain reste la revue de la PR et la CI.
- Refus si le secret est absent ou si l'URL contient `-pooler`.

### Fenêtre « nouveau code, ancien schéma » (risque principal)
Vercel déploie `main` dès la fusion ; la migration part en parallèle (environ 1 minute). Entre les deux, le nouveau code tourne sur l'ancien schéma (erreurs `P2022`, colonne absente). Pour #370 : `captainId`, `lastTeamLeftAt`, `captainLastActivityAt`.
- Après chaque fusion d'une PR à migration, **attendre que le run « Migrations Production » soit vert** avant de fusionner la suivante ; s'il est rouge : arrêt.
- Le sens inverse (ancien code, nouveau schéma) est sûr tant que la migration est additive (colonnes nullables ou avec défaut). Exception de #370 : l'index unique `(communityId, userId)` sur `CommunityTeamMember` fait échouer l'ancien code qui ajouterait un second rattachement pendant la fenêtre.

### Échec d'une migration
- Postgres exécute le SQL multi-instructions d'une migration dans une transaction : pas de changement partiel.
- Prisma marque quand même la migration « échouée » et refuse la suivante (P3009). Après contrôle manuel : `prisma migrate resolve --rolled-back <nom>`, puis nouvelle migration corrigée. Jamais de modification de la migration existante.
- Arrêt propre : l'étape « Consignes en cas d'échec » écrit la marche à suivre dans le résumé du run.

### Restauration vérifiable
1. Avant la première fusion avec migration : dans Neon, créer une branche à un instant donné depuis `production`, vérifier qu'elle s'ouvre avec les données, puis décider de son sort (propriétaire). Ne jamais supprimer les branches de sauvegarde existantes.
2. Pendant : relever l'heure UTC du résumé « Point de restauration Neon ».
3. Après échec grave : restaurer `production` à cette heure (console Neon), sur décision du propriétaire uniquement.

### Contrôles que seul le propriétaire peut faire
- Rôle de migration (`neondb_owner` ou dédié) : en lecture seule, `SELECT current_user, has_database_privilege(current_user, current_database(), 'CREATE');` puis droit `CREATE` sur le schéma `public`. Ne pas coller le résultat avec une URL.
- Cible : l'hôte de l'URL est celui de la branche `production`, base `neondb`, hôte direct (sans `-pooler`).
- Réglages GitHub : environnement `production-migrations` (relecteurs facultatifs : aucun aujourd'hui, choix du propriétaire) avec **branches de déploiement limitées à `main`** ; protection de `main` avec `verify` et `immutable` obligatoires. Au dernier relevé (#400), `main` n'avait aucune règle de protection : sans elle, rien n'empêche une fusion sans CI verte.
- Avant #370 : `node scripts/check-team-membership-duplicates.mjs` contre Production en lecture seule (doublons d'appartenance, créateurs orphelins).

## Critères du cahier 21.4 et leur preuve

Cahier C061 : « structure vérifiée, sauvegarde, tests, retour arrière, validation de la bascule ». Chaque critère a une preuve exécutable (`src/lib/migrations-criteres.test.ts`, dans la CI) ou, quand il exige Neon, un geste humain décrit ci-dessous.

| Critère | Preuve exécutable | Geste humain (hors accès du code) |
| --- | --- | --- |
| Structure vérifiée | Noms au bon format, `migration.sql` non vide, verrou PostgreSQL, horodatages récents uniques, **migrations récentes additives** (aucun `DROP`, `TRUNCATE`, renommage, `DELETE FROM`, changement de type) ; check CI « immutable » (`scripts/check-migrations-immutable.mjs`) | — |
| Sauvegarde | Le workflow de production ne fait que `migrate deploy`, depuis `main`, dans l'environnement protégé `production-migrations`, une exécution à la fois, URL poolée refusée ; jamais de `reset`, `db push`, `migrate dev` ni `--accept-data-loss` | Créer une branche Neon datée avant une migration risquée et noter l'heure ; essai de restauration : [audit/procedure-restauration.md](audit/procedure-restauration.md) |
| Tests | Suite Postgres de la CI (4 tranches) sur une base jetable après `prisma migrate deploy` ; `migrations-rollback.integration.test.ts` | — |
| Retour arrière | `prisma/rollbacks/<nom>.sql` obligatoire pour toute migration à partir du 23/11/2026, en-tête « manuel », jamais exécuté par un script ni un workflow, sans `DROP DATABASE`/`TRUNCATE` | Exécuter le fichier à la main sur une branche Neon, après décision du propriétaire |
| Validation de la bascule | Garde de build « anti-fenêtre » en lecture seule (`scripts/assert-migrations-applied.mjs`, `MIGRATION_GATE_ENFORCE`) ; le build n'exécute aucune migration ; run « Migrations Production » vert avant la PR suivante | Lire le run vert après chaque fusion avec migration |
| Lot C (#881), `20261209110000_team_recruitment_modes` | Migration additive : un enum et une colonne `CommunityTeam.recruitmentMode`, valeur par défaut `OPEN`, équipes déjà `isRecruiting=false` initialisées à `CLOSED`; critères structure/rollback (`src/lib/migrations-criteres.test.ts`, `src/lib/migrations-rollback.test.ts`) et exécution PostgreSQL (CI après `prisma migrate deploy`, `src/lib/migrations-rollback.integration.test.ts`); rollback manuel `prisma/rollbacks/20261209110000_team_recruitment_modes.sql` | Avant toute application en Production, créer une sauvegarde Neon datée; après fusion, vérifier « Migrations Production » vert et que la bascule est appliquée avant la PR suivante |
| Défis Tower simples, `20261218120000_tower_proof_images` | Migration additive : colonne JSON `TowerChallengeAttempt.proofImages` (nulle par défaut), aucune contrainte modifiée (une preuve du site écrit le marqueur `0` dans `proofChannelId` / `proofMessageId`) ; aucune ligne existante modifiée ; rollback manuel `prisma/rollbacks/20261218120000_tower_proof_images.sql` | Après fusion, vérifier « Migrations Production » vert avant la PR suivante |
| Boîte à idées, `20261223130000_idea_box` | Migration additive : tables vides `Idea` et `IdeaSupport`, enum `IdeaStatus`, valeur `IDEA_STATUS` ajoutée à `NotificationType` (`ADD VALUE IF NOT EXISTS`, non utilisée dans la migration) ; aucune ligne existante modifiée ; rollback manuel `prisma/rollbacks/20261223130000_idea_box.sql` (supprime les idées, laisse la valeur d'enum) | Après fusion, vérifier « Migrations Production » vert avant la PR suivante et avant d'allumer `IDEA_BOX_ENABLED` |
| TCG raretés, `20261222120000_card_rarity_mythic_summit` | Migration additive : deux valeurs ajoutées à l'enum `CardRarity` (`MYTHIC`, `SUMMIT`, `ADD VALUE IF NOT EXISTS`, aucune valeur utilisée dans la migration), aucune carte ni ligne modifiée ; rollback manuel `prisma/rollbacks/20261222120000_card_rarity_mythic_summit.sql` (sans effet par défaut, procédure sûre de recréation du type en commentaire, à n'utiliser qu'après avoir vérifié qu'aucune carte n'a ces raretés) | Après fusion, vérifier « Migrations Production » vert avant la PR suivante |
| TCG octrois de la boutique, `20261222130000_card_grant_ledger` | Migration additive : valeur `SHOP_ROTATION` ajoutée à l'enum `BoosterSource` (`ADD VALUE IF NOT EXISTS`, non utilisée dans la migration), enum `CardGrantSource` et table vide `CardGrantLedger` (registre des cartes données) ; aucune ligne existante modifiée ; rollback manuel `prisma/rollbacks/20261222130000_card_grant_ledger.sql` (supprime le registre, laisse la valeur d'enum). Le rollback de `20261220020000_tcg_cartes_boosters` supprime aussi cette table, dont la clé étrangère bloquerait la suppression de `Card` | Après fusion, vérifier « Migrations Production » vert avant la PR suivante |
| Boutique tournante, 3 boosters par semaine, `20261222140000_shop_purchase_quantity` | Migration additive : colonne `ShopPurchase.quantity` (entier, 1 par défaut) ; aucune clé ni contrainte modifiée, les achats existants valent 1 ; rollback manuel `prisma/rollbacks/20261222140000_shop_purchase_quantity.sql` (revenir d'abord au code précédent) | Après fusion, vérifier « Migrations Production » vert avant la PR suivante et avant d'allumer `SHOP_ROTATION_ENABLED` |
| Polices de pseudo, `20261222150000_profile_name_font` | Migration additive : colonne facultative `ProfileCustomization.nameFontId` (nulle pour tous), aucune ligne existante modifiée ; rollback manuel `prisma/rollbacks/20261222150000_profile_name_font.sql` | Après fusion, vérifier « Migrations Production » vert avant la PR suivante |
| Pass de saison, `20261223120000_season_pass` | Migration additive : tables vides `SeasonPassClaim` et `SeasonPassSeason`, valeur `SEASON_PASS` ajoutée aux enums `XpReason` et `BoosterSource` (`ADD VALUE IF NOT EXISTS`, non utilisée dans la migration) ; aucune ligne existante modifiée ; rollback manuel `prisma/rollbacks/20261223120000_season_pass.sql` (supprime le registre, laisse les valeurs d'enum) | Après fusion, vérifier « Migrations Production » vert avant la PR suivante et avant d'allumer `SEASON_PASS_ENABLED` |
| Guerre des factions, `20261224110000_faction_war` | Migration additive : tables vides `FactionWar`, `FactionWarDeparture` et `FactionWarReward` ; aucune ligne existante modifiée ; rollback manuel `prisma/rollbacks/20261224110000_faction_war.sql` | Après fusion, vérifier « Migrations Production » vert avant la PR suivante et avant d'allumer `FACTION_WAR_ENABLED` |

## Retour arrière d'une migration (cahier §21.4)

Chaque migration créée à partir du 23 novembre 2026 a un fichier **manuel** `prisma/rollbacks/<nom>.sql` (garde : `src/lib/migrations-rollback.test.ts`). Il n'est **jamais** exécuté automatiquement. La CI le valide (`src/lib/migrations-rollback.integration.test.ts`) : sur la base de test, dans une transaction toujours annulée, retour arrière puis migration rejouée, sans erreur et sans changement final du schéma.

Une migration additive gêne rarement : l'ancien code ignore les colonnes en plus. **Préférer revenir au code précédent (Instant Rollback Vercel) en laissant la migration en place.** Le retour arrière SQL ne sert que si la migration elle-même pose problème.

Pour `20261209110000_team_recruitment_modes`, le retour manuel `prisma/rollbacks/20261209110000_team_recruitment_modes.sql` retire uniquement la colonne de mode et son enum après retour au code antérieur. Les choix de recrutement enregistrés seront perdus; les équipes, membres et autres données restent en place. Les gardes `src/lib/migrations-rollback.test.ts` et `src/lib/migrations-criteres.test.ts` exigent ce fichier et le contrôle C061.

Si Maxime décide de défaire une migration, suivre les étapes dans l'ordre. `<nom>` est le nom du dossier de la migration, par exemple `20261121100000_account_deletion_log`. Une étape qui ne donne pas le résultat attendu : **s'arrêter là**, garder une capture du message et demander de l'aide.

### Défaire

| # | Action (Maxime) | Résultat attendu | Si ça échoue |
| --- | --- | --- | --- |
| 1 | Vercel → le projet → Settings → Environment Variables : éteindre l'interrupteur de la fonction concernée. | La variable ne vaut plus `true`. | Passer à l'étape 2 : elle retire aussi la fonction. |
| 2 | Vercel → Deployments : sur un déploiement **d'avant** la fusion de la migration, « … » → **Instant Rollback**. | Ce déploiement est marqué comme celui de Production et le site s'ouvre. | Ne pas toucher à la base tant que le nouveau code est en ligne. |
| 3 | Noter l'heure UTC (point de restauration Neon, au cas où). | Heure écrite quelque part. | — |
| 4 | Console Neon → SQL Editor, branche `production` : coller tout le contenu de `prisma/rollbacks/<nom>.sql` et exécuter. | Message de succès, aucune ligne rouge. | Ne rien relancer au hasard : envoyer le message d'erreur. |
| 5 | Ouvrir une page du site. | La page s'affiche sans erreur. | Envoyer la capture et l'heure de l'étape 3. |

C'est fini. **Ne rien marquer dans la base** : la ligne de la migration reste dans `_prisma_migrations`, et c'est voulu. Elle évite que « Migrations Production » rejoue la migration tout seul. La commande `prisma migrate resolve --rolled-back` ne s'applique pas ici : Prisma la refuse (P3012), elle ne sert qu'à une migration **échouée** (voir « Échec d'une migration »).

Tant que la fonction n'est pas remise, **ne rien fusionner dans `main` et ne rien redéployer** : la base dit que la migration est appliquée, la garde de build laisserait donc passer un site dont les tables manquent.

### Remettre la fonction, plus tard

Seulement pour remettre la **même** migration. Si c'est la migration elle-même qui était fautive, ne pas faire ces étapes : demander une PR avec une **nouvelle** migration corrigée, qui recrée ce dont le code a besoin.

| # | Action (Maxime) | Résultat attendu | Si ça échoue |
| --- | --- | --- | --- |
| R1 | Ouvrir `prisma/rollbacks/<nom>.sql` et relever les lignes `-- rejouer : …` (souvent il n'y en a aucune). | La liste des noms : `<nom>`, plus ceux de ces lignes. | — |
| R2 | Console Neon → SQL Editor, branche `production` : exécuter la requête ci-dessous, avec chaque nom de la liste entre apostrophes, séparés par des virgules. | La console affiche une ligne par nom de la liste. | Zéro ligne ou moins de lignes : un nom est mal recopié. Corriger et exécuter de nouveau. |
| R3 | **Tout de suite après** : GitHub → Actions → « Migrations Production » → **Run workflow** sur `main`. | Run vert, qui finit par « Database schema is up to date ». | Ne pas passer à R4 : le site reste sur l'ancien code, qui fonctionne sans ces tables. Envoyer le journal du run. |
| R4 | Seulement si le fichier a des lignes `-- puis : …` : exécuter chacune dans la console Neon (sans `-- puis : `). | Message de succès pour chacune. | Envoyer le message d'erreur, ne pas passer à R5. |
| R5 | Vercel → Deployments : sur le déploiement le plus récent de `main`, « … » → **Promote to Production**. | Il est marqué comme celui de Production. | Relancer le déploiement (**Redeploy**), puis recommencer R5. |
| R6 | Rallumer l'interrupteur, redéployer, ouvrir la page de la fonction. | La page s'affiche sans erreur. | Revenir à « Défaire », étape 1. |

```sql
DELETE FROM "_prisma_migrations" WHERE migration_name IN ('<nom>') RETURNING migration_name;
```

Les données écrites dans les colonnes supprimées depuis la migration sont **perdues** : c'est pourquoi l'étape 2 (revenir au code sans toucher à la base) suffit presque toujours.

## Procédure de fusion d'une PR avec migration (modèle : #370)

À suivre dans l'ordre. Chaque étape a une preuve.

| # | Étape | Qui | Preuve |
| --- | --- | --- | --- |
| 1 | CI verte sur la tête exacte (`verify`, `rules`, `storage`, `immutable`, Vercel) et branche à jour avec `main` | Claude | Checks GitHub sur le SHA |
| 2 | Le SQL de la migration est identique dans toutes les branches de la pile (même empreinte Git) | Claude | `git rev-parse <branche>:prisma/migrations/<nom>/migration.sql` |
| 3 | Restauration éprouvée (voir ci-dessous) | Propriétaire | Branche de test ouverte et lisible, heure UTC notée |
| 4 | Précontrôle Production en lecture seule : Actions → « Précontrôle Production (lecture seule) » → approuver | Propriétaire | Résumé du run : 0 inachevée, 0 doublon, 0 orphelin ; dernière migration attendue |
| 5 | Garde de build en application stricte : `MIGRATION_GATE_ENFORCE=true` dans Vercel Production, après lecture du rapport (voir « Garde de build ») | Propriétaire | Ligne `[migration-gate] … Schéma à jour` dans le journal d'un build Production |
| 6 | Fusion, puis vérification que le run « Migrations Production » (automatique) est vert | Propriétaire | Résumé : heure UTC de restauration, `migrate status` avant et après |
| 7 | Vérifier que `migrate status` après indique « Database schema is up to date » et que la nouvelle migration figure parmi les appliquées | Propriétaire | Fin du résumé du run |
| 8 | Seulement alors, vérifier le déploiement Vercel Production et tester une page d'équipe | Propriétaire | Déploiement READY, page sans erreur |

Le précontrôle (`scripts/precheck-team-membership.mjs`) ouvre une transaction `READ ONLY`, ne lit que des compteurs et n'écrit ni l'URL ni aucun identifiant. Il partage le groupe de concurrence `migrate-production` : il ne peut pas tourner pendant une migration.

### Garanties de restauration Neon : ce qui est établi et ce qui ne l'est pas
- **Non vérifié depuis le dépôt** : la durée de conservation de l'historique du projet (elle dépend du plan Neon) et donc l'instant le plus ancien restaurable. Le lire dans la console Neon (réglages du projet, restauration instantanée) **avant** la fusion, et noter qu'elle couvre bien l'heure de la migration.
- **Établi par la documentation Neon** : la restauration instantanée (point dans le temps) est distincte de « Reset from parent », qui remplace une branche enfant par l'état **courant** de son parent et ne permet donc pas de revenir en arrière. Après une restauration depuis un instantané, « Reset from parent » peut être indisponible jusqu'à 24 h.
- **Éprouver** : créer une branche à l'instant voulu depuis `production`, s'y connecter en lecture, compter des lignes d'une table connue, puis noter l'heure et décider du sort de la branche. Ne jamais supprimer `backup-avant-tower-migrations-20261030`.
- **Limite** : une restauration revient aussi sur les données écrites par les joueurs après l'heure notée. Elle est donc un dernier recours ; une migration additive qui échoue est annulée par PostgreSQL sans restauration.

### Fenêtre « nouveau code, ancien schéma » : options étudiées (option A retenue le 17 novembre 2026)
**Décision du propriétaire : option A.** Elle est décrite et implémentée dans la section « Garde de build » ci-dessous ; les options B et C sont conservées pour mémoire.

Vercel déploie `main` dès la fusion, la migration peut tarder ou échouer. Pour ne pas dépendre de sa rapidité :

**Option A (retenue) : garde de build en Production.** Dans `scripts/build.mjs`, si `VERCEL_ENV=production`, comparer les dossiers de `prisma/migrations` du commit aux lignes terminées de `_prisma_migrations` (lecture seule, `DATABASE_URL` du build). S'il en manque une : le build échoue, **le déploiement précédent reste servi**. Une fois la migration appliquée (run vert), redéployer le même commit (bouton Redeploy ou hook). Pas de secret supplémentaire ; le build rouge pendant l'attente est attendu. Coûts : le build dépend de la base (échec fermé si elle est injoignable) et le rôle du build doit pouvoir lire `_prisma_migrations`. Les Preview ne sont pas concernées.

**Option B : étape « Ignored Build Step » + Deploy Hook.** Le script d'ignorance de #423 saute le build Production quand le commit touche `prisma/migrations/**` ou `schema.prisma` ; `migrate-production.yml` appelle ensuite un Deploy Hook Vercel après `migrate deploy` réussi. Ordre garanti par construction (migration, puis déploiement), mais exige un secret de hook (action du propriétaire) et une erreur dans le script d'ignorance bloquerait des déploiements légitimes.

**Option C : code tolérant (expand/contract).** Le nouveau code n'utilise la colonne qu'après détection de son existence. Aucune dépendance d'ordre, mais coûteux et source d'erreurs : non retenu.

L'option A est implémentée, livrée en mode rapport. Tant que `MIGRATION_GATE_ENFORCE=true` n'est pas défini dans Vercel Production, la seule protection reste d'approuver le run immédiatement après la fusion.

## État des piles après #370 (relevé du 17 novembre)
- Le SQL de `20261104140000_tower_team_membership_policy` et celui de `20261105120000_tower_launch_channels_appeals_matchmaking` sont identiques (même empreinte Git) dans les branches de #370, #406, #407, #408 et #416.
- Simulation de `main` + #370 fusionnée : #406, #407, #408 et #416 fusionnent sans conflit.
- #444 entrerait en conflit sur `prisma/schema.prisma`, `src/lib/community-teams.ts` et `.env.example` : c'est à son propriétaire de le résoudre après la fusion de #370.

## Garde de build « anti-fenêtre » (option A, décidée le 17 novembre 2026)

**Objectif** : un déploiement Production dont le code attend une migration non encore appliquée ne doit jamais devenir accessible.

### Fonctionnement
1. `scripts/build.mjs` exécute, entre `prisma generate` et `next build`, `scripts/assert-migrations-applied.mjs`.
2. En **Production** (`VERCEL_ENV=production`), la garde compare les dossiers de `prisma/migrations` du commit aux lignes **terminées** de `_prisma_migrations` (transaction `READ ONLY`, aucune écriture).
3. S'il manque une migration, ou s'il en reste une inachevée, le build **échoue** : Vercel ne crée pas de nouveau déploiement Production et **le précédent reste servi**.
4. Le workflow « Migrations Production » s'exécute automatiquement dans `production-migrations` (sans relecteur). Après `migrate deploy` et `migrate status` réussis, il appelle un Deploy Hook Vercel (secret facultatif `VERCEL_DEPLOY_HOOK_URL` de l'environnement) : le nouveau build passe alors la garde. Sans hook : bouton **Redeploy** de Vercel sur le dernier commit de `main`. Un hook en échec n'est pas un échec de migration : avertissement et consigne de redéploiement manuel.
5. Les Preview, le build local et la CI ne sont pas concernés (la garde se désactive hors Production).

### Mise en service progressive (obligatoire)
La garde est livrée en **mode rapport** : sans `MIGRATION_GATE_ENFORCE=true` elle journalise le résultat et ne bloque jamais.
1. Fusionner la PR de la garde (aucune migration, ne déclenche pas le workflow de migration).
2. Lire dans le journal du premier build Production la ligne `[migration-gate]` : elle doit indiquer « Schéma à jour ». Si elle signale une migration en attente ou une base illisible, **ne pas activer** : corriger d'abord (par exemple, une migration déjà fusionnée mais jamais appliquée).
3. Dans Vercel, environnement **Production** seulement, définir `MIGRATION_GATE_ENFORCE=true`. Le flag ne doit pas exister en Preview.
4. Éventuellement créer le Deploy Hook Vercel (branche `main`) et l'ajouter comme secret `VERCEL_DEPLOY_HOOK_URL` de l'environnement `production-migrations`.

### Serveur maison (hors Vercel)
`GAMENIGHT_MIGRATION_GATE=strict` active la même garde, toujours bloquante, là où ni `VERCEL` ni `VERCEL_ENV` n'existent. Absente, rien ne change ; toute autre valeur est refusée ; sur Vercel, elle est ignorée.
1. Appliquer d'abord les migrations sur la base du serveur : `npx prisma migrate deploy`.
2. Poser la variable **là où le contrôle tourne**, avec `DATABASE_URL` ou `MIGRATION_GATE_DATABASE_URL` (lecture seule), puis lancer `node scripts/assert-migrations-applied.mjs` avant de démarrer la nouvelle version. `npm run build` le lance aussi, et `scripts/gamenight-server.mjs` (image Docker, systemd) le lance au démarrage quand la variable est posée ; `npx next build` seul non.
3. Code de sortie différent de 0 : ne pas démarrer cette version.

### Secrets et périmètre de lecture
- La garde ne lit **rien** hors Production : `VERCEL_ENV !== production` la fait sortir avant tout accès à une variable de connexion. Les builds Preview (branches, PR) n'ouvrent donc aucune connexion, même si une variable de base est présente dans leur environnement.
- **Recommandé : un rôle dédié en lecture seule.** Créer dans Neon un rôle `migration_gate` avec uniquement `CONNECT`, `USAGE` sur le schéma `public` et `SELECT` sur `public."_prisma_migrations"`, puis définir son URL dans la variable `MIGRATION_GATE_DATABASE_URL` de Vercel, **environnement Production seulement**. Sans elle, la garde utilise `DATABASE_URL` (rôle de l'application) : la transaction `READ ONLY` limite alors le risque mais le build tourne avec un rôle d'écriture. Ne jamais copier cette URL dans le dépôt, les journaux ou une PR.
- Requêtes : trois instructions SQL fixes (`SET TRANSACTION READ ONLY`, deux `SELECT` sur `_prisma_migrations`), sans valeur interpolée ; délai de 20 s ; les messages ne contiennent que des noms de migration, des compteurs et un code d'erreur.
- Contributions non fiables : une branche de fork ne reçoit pas les variables Vercel. Pour une branche du dépôt, le build Preview exécute le code de la branche (risque propre à Vercel, inchangé) ; seule la Production (`main`, code relu) exécute la lecture de la garde. Garder « Deployment Protection » et l'autorisation des builds de PR externes activées côté Vercel.

### Comportement strict (flag à `true`)
- Migration manquante ou inachevée : build refusé, noms des migrations manquantes dans le journal.
- Base illisible, `DATABASE_URL` absent, délai de 20 s dépassé : build refusé (échec fermé). Les messages n'affichent jamais l'hôte ni l'URL.
- Secours en cas d'urgence quand la base est injoignable : promouvoir un déploiement précédent depuis Vercel, ou retirer `MIGRATION_GATE_ENFORCE` (décision du propriétaire, tracée dans les réglages Vercel).

### Séquence avec la garde en application stricte (complète les étapes 5 à 8 ci-dessus)
1. CI verte sur le SHA exact ; garde en application stricte.
2. Fusion de la PR : le build Production **échoue volontairement** (ligne `Build refusé`), l'ancien déploiement reste servi.
3. Approuver le run « Migrations Production » ; vérifier l'heure UTC de restauration, `migrate status` avant et après.
4. Le hook (ou Redeploy manuel) relance un build : la ligne `Schéma à jour` apparaît et le déploiement devient accessible.
5. Contrôle de l'ancien code pendant l'attente : la page d'équipe d'avant la fusion fonctionne toujours.

### Limites connues
- Le comportement « le précédent déploiement reste servi après un build échoué » est celui de Vercel ; il n'est pas démontrable depuis le dépôt (voir la section de démonstration dans la PR).
- La garde lit `_prisma_migrations` avec `DATABASE_URL` du build (URL poolée) ; si le pooler refuse la lecture, le mode rapport le révèle avant l'activation.
- Elle ne vérifie que « toutes les migrations du commit sont appliquées », pas la forme du schéma : une migration appliquée manuellement et marquée terminée passe.

## Activation stricte de la garde : preuves à réunir, dans l'ordre

`MIGRATION_GATE_ENFORCE=true` ne se définit qu'après ces quatre preuves.

1. **Le schéma Production est à jour.** Actions → « Précontrôle Production (lecture seule) » → approuver. Le résumé « Garde de build : simulation stricte » doit afficher « N migration(s) dans le commit, N appliquée(s) en base » puis « Schéma à jour ».
2. **La connexion de lecture seule fonctionne.** Ajouter (facultatif mais recommandé) le secret `MIGRATION_GATE_DATABASE_URL` à l'environnement `production-migrations` : URL du rôle `migration_gate` (SELECT seul). Relancer le précontrôle : la ligne « source de connexion » doit indiquer `MIGRATION_GATE_DATABASE_URL (rôle dédié)` et la simulation doit réussir. Sans ce secret, la simulation teste l'URL de migration, qui n'est pas représentative du rôle du build.
3. **Le build Vercel lit bien la base.** Définir la même URL dans `MIGRATION_GATE_DATABASE_URL` de Vercel (Production seulement), puis lire dans le journal du premier build Production en mode rapport : `source de connexion : MIGRATION_GATE_DATABASE_URL (rôle dédié)` et `Schéma à jour`. Ce build prouve le chemin réel de Vercel (pooler, réseau), que la simulation GitHub (connexion directe) ne prouve pas.
4. **Activer** : `MIGRATION_GATE_ENFORCE=true` dans Vercel, environnement Production seulement.

Si l'une des preuves échoue (migration en attente, base illisible, rôle refusé), ne pas activer : corriger d'abord.

## Vérification de restauration Neon (lecture seule, sans toucher à Production)

Objectif : prouver qu'une restauration à un instant donné fonctionne dans ce projet, avant la première migration.

1. Lancer le précontrôle : le résumé « Empreinte de la base » donne l'empreinte **E1** (compteurs et dates, aucune donnée personnelle) et son heure UTC **T1**.
2. Dans Neon, créer une **branche** depuis `production` à l'instant **T0** (par exemple T1 − 15 min). Ne jamais lancer une restauration de la branche `production`, ne jamais supprimer les branches de sauvegarde existantes.
3. Dans la console SQL de cette branche, coller le contenu de `scripts/restore-fingerprint.sql` : empreinte **E0**.
4. Comparer E0 et E1 : `migrations_terminees` et `derniere_migration` identiques ; les autres compteurs ≤ E1 ; les dates « la plus récente » ≤ T0. Un écart est normal s'il s'explique par l'activité entre T0 et T1.
5. Consigner dans l'issue #400 : nom de la branche, T0, T1, E0, E1. Aucune URL.

Ce que cela prouve : la restauration à un instant donné ouvre une base lisible qui contient les données et les migrations attendues. Ce que cela ne prouve pas : la durée maximale de conservation de l'historique (à lire dans les réglages Neon) ni le temps d'une vraie restauration de Production.

## Runbook — `20261202090000_potes_favoris` (en attente de l'accord du propriétaire)

Migration **additive** de la refonte Potes (PR #772) : création de la table `PoteFavorite`, de son index unique `(ownerId, targetId)` et de ses clés étrangères en cascade vers `User`. Aucune colonne existante modifiée, aucun `DROP`, aucune donnée réécrite. Le code de la PR lit cette table : la fenêtre « nouveau code, ancien schéma » produit des `P2021` (table absente) tant que la migration n'est pas appliquée, d'où l'ordre ci-dessous.

### 1. Avant la fusion (propriétaire, Production)

1. Accord explicite donné pour **cette** migration (la fusion vaut accord, cf. « Cycle » ; sans accord, ne pas fusionner #772).
2. Sauvegarde : dans Neon, créer une branche depuis `production` à l'instant T0 et noter T0 (UTC). Ne jamais restaurer `production` ni supprimer les branches de sauvegarde existantes.
3. Empreinte : lancer le précontrôle (Actions → « Précontrôle Production (lecture seule) »), noter l'empreinte **E1**, son heure UTC **T1** et les compteurs qu'elle contient.
4. Vérifier que le secret `PRODUCTION_MIGRATION_DATABASE_URL` est l'URL **directe** (sans `-pooler`) : le workflow refuse sinon.
5. Vérifier qu'aucun autre run « Migrations Production » n'est en cours (le `concurrency` sérialise, mais une fusion groupée brouille le diagnostic).

### 2. Fusion et application

1. Fusionner **#772 seule** (squash), sans autre PR à migration dans le même push.
2. Ouvrir immédiatement le run « Migrations Production » : le résumé doit afficher « Point de restauration Neon » (heure UTC), l'état avant, puis l'application.
3. **Attendre le run vert** avant toute autre fusion. Un run rouge = arrêt complet, aucune fusion suivante.
4. Relever dans le résumé : heure UTC du point de restauration, `prisma migrate status` final, et l'absence de `P3009`.

### 3. Contrôles après application (lecture seule)

1. `prisma migrate status` : « Database schema is up to date » et `20261202090000_potes_favoris` listée comme appliquée.
2. Table et index présents :
   `SELECT to_regclass('public."PoteFavorite"') IS NOT NULL;` → `true`
   `SELECT indexdef FROM pg_indexes WHERE tablename = 'PoteFavorite';` → index unique `(ownerId, targetId)` présent (`PoteFavorite_ownerId_targetId_key`), plus l'index `PoteFavorite_targetId_idx` sur `(targetId)`.
3. Contraintes : `SELECT conname, confdeltype FROM pg_constraint WHERE conrelid = 'public."PoteFavorite"'::regclass;` → deux FK en `c` (cascade).
4. Données : `SELECT count(*) FROM "PoteFavorite";` → `0` attendu juste après application (table neuve).
5. Empreinte après migration : les compteurs métier sont **identiques** à E1 (aucune donnée touchée) et `migrations_terminees` vaut E1 + 1.
6. Application : `/potes` s'ouvre, ajouter puis retirer un favori, vérifier la persistance après rechargement, et `/potes/<id>` reste accessible. Aucun `P2021`/`P2022` dans les journaux Vercel.
7. Rollback disponible, **non exécuté** : `prisma/rollbacks/20261202090000_potes_favoris.sql` (fourni dans #772) supprime la table et ses dépendances. À n'utiliser que sur décision du propriétaire, après sauvegarde, jamais via `migrate resolve` seul.

### 4. Récupération en cas d'échec

- **Échec pendant l'application** : Postgres exécute le SQL en transaction, donc aucun état partiel. Prisma peut néanmoins marquer la migration en échec (`P3009`) et bloquer les suivantes. Contrôler la base en lecture seule, puis `prisma migrate resolve --rolled-back 20261202090000_potes_favoris` et corriger par une **nouvelle** migration : ne jamais modifier celle-ci.
- **Code déployé sans table (P2021 persistant)** : appliquer la migration depuis le workflow (`workflow_dispatch` sur `main`) ; si l'échec est structurel, restaurer la branche Neon à l'heure UTC du résumé, puis redéployer le commit précédent.
- **Données incohérentes après application** : restauration Neon à l'heure UTC notée, sur décision du propriétaire uniquement, puis nouvelle migration additive correctrice. La perte éventuelle se limite aux favoris créés après l'application (table neuve, aucune donnée métier existante touchée).
- **Journal** : consigner dans #772 l'heure UTC, le SHA fusionné, le résultat du run, E1/après et les contrôles 3 et 6. Aucune URL, aucun secret.
