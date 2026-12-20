# Lancement — la ligne d'arrivée (GO / NO-GO)

## Décisions de Maxime du 29/11/2026 (remplacent les points « à décider » correspondants)

| Sujet | Décision | Ce que ça change dans ce document |
| --- | --- | --- |
| Date d'ouverture | **Aucune date promise.** On ouvre dès que les 61 lignes actives sont vertes (règle D1). | Aucun jour de lancement n'est écrit nulle part (annonces comprises : « dès que tout est prêt »). |
| Capacité (D3) | **Rester en gratuit et surveiller.** Pas d'offre payante pour l'instant. | Critère D3 : la décision est prise ; la surveillance reste à mettre en place (voir [CAPACITE.md](CAPACITE.md), alerte de panne ci-dessous). |
| Alerte de panne (D2) | **MP Discord à Maxime.** | Critère D2 : canal d'alerte décidé ; le moniteur et une alerte de test reçue restent à prouver. |
| Salon de retours (C5) | **#retours.** | Critère C5 : le salon est désigné ; sa création (ou son identification) et le message épinglé restent à faire. |
| Bêta avec les potes | **Aucune bêta.** Annonce directe à 61/61. | Aucune étape de bêta dans ce document ; le premier public est celui de l'annonce. |
| Récompenses de saison (C050) | **Premier palmarès réel : S1 2026-2027, clôture le 31 mars 2027** (rien à attribuer pour S3 · 2026). Preuve acceptée : scénario automatisé de fin de saison à 6 comptes + vérification Discord réelle de l'annonce et du rôle Champion (décision du 29/11, 20h50). | Voir C050 dans [CAHIER_FINAL.md](CAHIER_FINAL.md) : ligne non verte. |

> Ces décisions sont consignées, **aucun point n'est coché comme fait** : chaque critère garde son statut réel et sa preuve attendue.


> État documentaire mis à jour le 27 novembre 2026. Aucun jour de lancement n’est fixé : l’ouverture intervient lorsque les **61 lignes actives** du cahier sont toutes vertes selon la règle de preuve ci-dessous. Les exigences C095 à C103 (9 lignes reportées) restent hors lancement ; C098 ne sera jamais activée en v1. Sources : code de `main`, variables de Production lues dans Vercel (valeurs « Sensibles » illisibles), base Neon lue par une requête `SELECT`, exécutions GitHub. Ce document **remplace** pour le jour J : [CHECKLIST_LANCEMENT.md](CHECKLIST_LANCEMENT.md), [PLAN_TESTS.md](PLAN_TESTS.md) (à exécuter), [CONTROLE_SECURITE.md](CONTROLE_SECURITE.md) et les 21 constats « avant ouverture » de [AUDIT_APP_20261120.md](AUDIT_APP_20261120.md).
>
> **Règle du lancement** (décision de Maxime, amendée le 27/11) : aucun flag ne sera allumé sans son accord explicite. GO = 61/61 lignes actives vertes, avec une preuve datée et consignée selon la règle amendée : **ZeyFro ou Melah** sont acceptés ; l’**accès, la visibilité, la confidentialité et l’arrivée** se vérifient avec **Melah** ; pour les lignes à **3 comptes ou plus**, un **scénario automatisé multi-utilisateurs** est accepté, les **éléments Discord** restant vérifiés en réel. Les 9 lignes C095–C103 restent exclues de ce seuil ; C098 demeure désactivée en v1. Aucun lancement à date fixe.
>
> **Lecture.** ✅ fait et vérifié · 🔴 à faire avant l'annonce · 🟠 à faire, non bloquant · ⬜ non vérifiable d'ici (preuve à apporter). Responsables : **Maxime** (comptes, décisions, secrets), **ChatGPT** (gestes dans Discord et dans les consoles, guidé pas à pas), **Claude Code** (code et documentation).

---

## 1. Les critères (liste fermée)

**GO = 61/61 lignes actives vertes.** Une ligne ne passe au vert qu’avec une preuve datée et consignée, selon la règle amendée du 27/11 : ZeyFro ou Melah ; accès, visibilité, confidentialité et arrivée vérifiés avec Melah ; scénario automatisé multi-utilisateurs accepté à partir de 3 comptes, éléments Discord vérifiés en réel. C095–C103 sont reportées et exclues du lancement ; C098 ne s’allume jamais en v1. Aucun lancement à date fixe.

### A. Base de données et déploiement

| # | Critère | Responsable | Statut réel | Preuve attendue |
| --- | --- | --- | --- | --- |
| A1 | Migrations à jour | Claude Code | ✅ **159 dossiers de migration dans `prisma/migrations`**, tous appliqués par le workflow « Migrations Production » : **35 runs, tous verts**, dernier n° 35 (24/11 00:28 UTC, commit `4685ceb2`, migration `20261124120000_server_error_log`). Les migrations s'appliquent **automatiquement à la fusion** dans `main` (aucune approbation : environnement sans relecteur) ; après chaque fusion à migration, vérifier que le run est vert. | GitHub → Actions → « Migrations Production ». |
| A2 | Production déployée sur le dernier `main`, état READY | Claude Code | ✅ Vérifié le 25/11 : déploiement Production `dpl_8aqUmjR9VU3G9qv51dnN3iaPUC4N`, READY sur le commit `ccbba827` de `main` (#621). Recontrôler après toute nouvelle fusion. | Vercel → Deployments : Production READY sur le dernier `main`. |
| A3 | Aucune fusion pendant la semaine du lancement | Maxime | 🟠 Des PR ont encore été fusionnées le 25/11 pendant la recette ; geler les fusions une fois le cahier et les tests verts, juste avant l'annonce unique. | Liste des PR et date du gel avant le message de lancement. |
| A4 | Sauvegarde : retour arrière possible | Maxime + ChatGPT | 🔴 L'offre Neon gratuite ne garde que **6 heures** d'historique : une erreur vue le lendemain n'est plus réparable. Créer une **branche de sauvegarde** juste avant l'annonce. | Capture de la branche de sauvegarde datée dans la console Neon. |

### B. Pages légales et données personnelles

| # | Critère | Responsable | Statut réel | Preuve attendue |
| --- | --- | --- | --- | --- |
| B1 | Pages légales en ligne, complètes | Claude Code | ✅ `LEGAL_PAGES_ENABLED` et les 4 `LEGAL_*` posés ; plus aucun « À COMPLÉTER » (#516, test qui échoue s'il en réapparaît un) ; âge minimum **13 ans** | `/mentions-legales`, `/confidentialite`, `/conditions` s'ouvrent sans connexion. |
| B2 | Adresse de contact lue | Maxime | 🟠 renseignée (adresse personnelle, publiée en clair) ; une adresse dédiée éviterait le spam | Un e-mail de test reçu et lu. |
| B3 | Région du stockage de fichiers (Vercel Blob) | Maxime | 🟠 inconnue ; la politique dit « réseau mondial de Vercel » (vrai, mais imprécis) | Capture de Vercel → Storage → le magasin Blob → région. |
| B4 | Export et suppression de compte | Maxime | ✅ code + interrupteur allumé + migration appliquée ; 🔴 **test humain à faire** (compte de test) | Fichier JSON exporté (gardé privé) ; capture « Ancien membre » après suppression. |

### C. Discord

| # | Critère | Responsable | Statut réel | Preuve attendue |
| --- | --- | --- | --- | --- |
| C1 | **15 commandes enregistrées** | ChatGPT (guidé) + Maxime | 🔴 l'enregistrement s'arrêtait à 5/13 sur la limite de débit Discord ; **corrigé par la PR #518 (fusionnée)**. Reste à faire : ouvrir `/admin/discord-commands`, « Enregistrer », recliquer tant qu'il reste des lignes « en attente ». | Capture du tableau : 15 lignes « enregistrée » ou « déjà à jour ». Procédure de preuve : [PROCEDURES_PREUVES.md](PROCEDURES_PREUVES.md) § C002. |
| C2 | **Catalogue de défis rempli** | ChatGPT (guidé) | ✅ Vérifié en Production le 25/11 : 90 définitions solo actives et 30 définitions d'équipe actives pour The Tower ; un défi attribué est visible sur `/tower`. | Requête `SELECT mode, active, count(*)` sur `TowerChallengeDefinition` filtrée par `Community.discordGuildId` (lecture seule), plus affichage réel de `/tower`. |
| C3 | Bot sans Administrateur | ChatGPT (guidé) | 🔴 le rôle **Workshop** (Administrateur) est porté par 12 bots, et GameNight a Administrateur via **AppBot** : suivre [PERMISSIONS_BOTS.md](PERMISSIONS_BOTS.md) | Capture des rôles de chaque bot, sans Administrateur ; tests de [PERMISSIONS_BOTS.md](PERMISSIONS_BOTS.md) passés. Procédure de preuve : [PROCEDURES_PREUVES.md](PROCEDURES_PREUVES.md) § C011 et § C056. |
| C4 | Message du guide corrigé | ChatGPT | 🔴 il dit encore « Tes étages actuels restent en place » ; texte de remplacement dans [MESSAGES_LANCEMENT.md](MESSAGES_LANCEMENT.md) | Capture du message édité, datée. |
| C5 | Salon de retours et de bugs | ChatGPT | 🔴 salon décidé le 29/11 : **#retours** ; à créer ou désigner, avec un message épinglé ; texte prêt dans [MESSAGES_SALONS.md](MESSAGES_SALONS.md) (29 salons, 15 commandes) | Lien du salon #retours avec son message épinglé. |
| C6 | Portail Discord Developer vérifié | Maxime | ⬜ adresse de retour OAuth, adresse des interactions, scopes | Capture des réglages. |
| C7 | Annonces et MP partent bien | Maxime | ⬜ `NOTIFICATION_EXECUTOR_ENABLED` présent mais valeur cachée ; dépend aussi de cron-job.org | Une soirée de test crée une annonce dans le bon salon et un MP. Procédure de preuve : [PROCEDURES_PREUVES.md](PROCEDURES_PREUVES.md) § C003 et § C093. |

### D. Fonctionnement et surveillance

| # | Critère | Responsable | Statut réel | Preuve attendue |
| --- | --- | --- | --- | --- |
| D1 | Tâches automatiques actives | Maxime | ✅ 17 tâches cron-job.org activées, 0 désactivée ; le tableau de bord du 25/11 affichait 17 succès et 0 échec. Les journaux Vercel du 25/11 confirment l'exécution de notifications, rappels, Steam, boosters et effacement Discord en simulation. Les cadences, méthodes HTTP et alertes e-mail encore erronées restent à corriger selon ALLUMAGES.md ; ne pas considérer la recette des tâches comme achevée. | Audit de la liste des tâches et journaux Production du 25/11 ; écarts consignés dans ALLUMAGES.md. |
| D2 | Alerte de panne | Maxime | 🔴 canal décidé le 29/11 : **MP Discord à Maxime** ; aucune surveillance prouvée ; un moniteur doit appeler `/api/health` avec l'en-tête `Authorization: Bearer <HEALTH_CHECK_SECRET>` (secret dédié, jamais `CRON_SECRET`) | Capture du moniteur et d'une alerte de test reçue par MP Discord. |
| D3 | Capacité suffisante pour l'afflux | Maxime | 🔴 **décision du 29/11 : rester en gratuit et surveiller** (pas d'offre payante pour l'instant) ; voir [CAPACITE.md](CAPACITE.md) : l'offre gratuite de Vercel (4 h de calcul par mois) et celle de Neon peuvent **couper le site** au-delà d'une centaine de membres actifs | Décision écrite (faite le 29/11 : gratuit + surveillance) ; relevé hebdomadaire du temps de calcul Neon et de l'usage Vercel consigné, alerte de panne reçue (D2). |
| D4 | Runbook prêt | Maxime | 🟠 [RUNBOOK.md](RUNBOOK.md) : tableau « Qui contacter » à remplir | Tableau rempli. |

### E. Sécurité

| # | Critère | Responsable | Statut réel | Preuve attendue |
| --- | --- | --- | --- | --- |
| E1 | Pages d'administration refusées aux visiteurs | Claude Code | ✅ `/admin` renvoie à l'accueil, `/api/compte/export` 401, cron 401, `/api/admin/discord-commands` en GET 405 (relevé du 22/11) | [CONTROLE_SECURITE.md](CONTROLE_SECURITE.md). |
| E2 | Aucun secret dans le code ni dans le navigateur | Claude Code | ✅ | Idem. |
| E3 | Double authentification sur Vercel, Neon, Discord, GitHub | Maxime | ⬜ | Capture de chaque page « Sécurité » du compte. |
| E4 | Preview isolée de la Production (constat V4-15) | Maxime + ChatGPT | 🔴 **écart trouvé** : `AUTH_SECRET`, `DISCORD_CLIENT_SECRET`, `DISCORD_WEBHOOK_URL`, `STEAM_API_KEY`, `IGDB_*` et `DEEPL_API_KEY` sont partagés entre Production et Preview. Un même `AUTH_SECRET` rend les sessions d'une Preview valables en Production. Donner à Preview son propre `AUTH_SECRET` et retirer `DISCORD_WEBHOOK_URL` de Preview. | Capture des variables : ces clés en « Production » seulement, ou avec une valeur propre à Preview. |
| E5 | En-têtes de sécurité réels | Maxime | ✅ Réponses HTTP 200 de `/` et `/mentions-legales` vérifiées le 25/11 : HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy et Content-Security-Policy sont présents. | En-têtes des réponses Production relevés via Vercel ; les routes API protégées ne sont pas couvertes par cet essai public. |
| E6 | Politique de sécurité du navigateur (CSP) bloquante | Claude Code | ✅ `/` et `/mentions-legales` renvoient `Content-Security-Policy` en Production, et non un en-tête `Report-Only` ; `object-src 'none'` et `frame-ancestors 'none'` sont appliqués. La directive `script-src` autorise encore `'unsafe-inline'` : durcissement à suivre après lancement. | Contrôle des réponses HTTP 200 en Production le 25/11 ; vérification ultérieure des chemins connectés à prévoir. |

### F. Tests humains ([PLAN_TESTS.md](PLAN_TESTS.md))

| # | Critère | Responsable | Statut réel | Preuve attendue |
| --- | --- | --- | --- | --- |
| F1 | Compte hors serveur refusé ; compte neuf accueilli | Maxime | 🔴 à faire | Captures N1 et N2. |
| F2 | Parcours membre sur ordinateur **et** téléphone | Maxime | 🔴 à faire | Captures R1 à R8 et N5. |
| F3 | Pings : créateur jamais mentionné, aucun `@everyone` | Maxime | 🔴 à faire (après C1 et C7) | Captures Discord. |
| F4 | Admin : contestation tranchée, commandes vérifiées | Maxime | 🟠 à faire | Captures A1 à A3. |

---

## 2. État des 21 constats « avant ouverture » de l'audit

Le triage de l'audit marque 15 constats « corrigé ». **Mais 5 d'entre eux ne sont corrigés que derrière un interrupteur éteint**, et la règle du lancement est de ne pas en allumer d'autres. Ils ne sont donc **pas visibles en Production**.

| Constat | Sujet | Statut dans l'audit | État réel en Production |
| --- | --- | --- | --- |
| V1-03 | Contact et signalement de contenu illicite | corrigé | ✅ pages légales en ligne |
| V1-04 | Export des données | corrigé | ✅ allumé (test humain : B4) |
| V1-05 | Fichiers effacés avec le compte | corrigé | ✅ allumé |
| V1-07 | Information sur les identifiants de plateformes | corrigé | ✅ politique en ligne |
| V1-09 | Tableau données, finalités, durées | corrigé | ✅ politique en ligne |
| V1-10 | Durées de conservation | action humaine | ✅ durées écrites dans la politique (#516). La purge automatique reste éteinte, ce que la politique dit. |
| V1-13 | Droit à l'image | corrigé | ✅ conditions en ligne |
| V1-14 | Région du stockage des médias | action humaine | 🟠 à faire (B3) |
| V1-15 | Sous-traitants et transferts hors UE | corrigé | ✅ politique en ligne, certifications DPF vérifiées le 22/11 |
| V1-17 | Vidéo YouTube chargée sans clic | corrigé | 🟠 **seulement mentionné** dans la politique : le chargement au clic (`MEDIA_PRIVACY_ENABLED`) est éteint |
| V1-19 | Âge minimum | corrigé | ✅ 13 ans |
| V1-22 | Conditions des API tierces | corrigé | ✅ |
| V1-23 | Lien « Aller au contenu » | action humaine | ✅ `SKIP_LINK_ENABLED` allumé |
| V3-02 | Connexion : « réservé aux membres » | corrigé | 🔴 **non visible** : `LAUNCH_TEXTS_ENABLED` éteint |
| V3-11 | Deux « étages » côte à côte | codé | ✅ décision du 23/11 : « Niveau d’XP » pour l’XP, « Étage » pour la Tour (PR Code 8) |
| V3-12 | Phrase sur la conservation des étages | corrigé | 🔴 **non visible** sur le site : `LAUNCH_TEXTS_ENABLED` éteint. À dire au moins dans Discord (C4). |
| V3-15 | The Tower dans le menu | corrigé | 🔴 **non visible** : `NAV_TOWER_ENABLED` éteint. La Tour n'est atteignable que par l'adresse `/tower`. |
| V3-18 | Blocs techniques sur la page de soirée | corrigé | 🔴 **non visible** : `LAUNCH_TEXTS_ENABLED` éteint |
| V3-23 | Lien d'évitement (doublon de V1-23) | action humaine | ✅ |
| V4-01 | Dependabot | corrigé | ✅ actif (5 PR en attente) |
| V4-15 | Isolation Preview / Production | action humaine | 🔴 écart trouvé (E4) |

> **Total des 21 constats : 14 ✅, 2 🟠 (V1-14, V1-17), 5 🔴 (V3-02, V3-12, V3-15, V3-18, V4-15).** Les constats V1-12 (EXIF), V3-07 et V3-08 (signalements) sont classés « après ouverture » ; ils restent sans objet tant que la galerie et la commande « Signaler » sont éteintes.

**Décision demandée à Maxime pour V3-02, V3-12, V3-15 et V3-18.** Ces quatre corrections sont **déjà dans le code** et ne demandent qu'un interrupteur d'affichage : `LAUNCH_TEXTS_ENABLED` et `NAV_TOWER_ENABLED`, sans migration et sans risque pour les données. Les laisser éteints contredit le produit : la Tour hors du menu, et un visiteur extérieur qui ne sait pas que l'accès est réservé. Je recommande une **exception à la règle** pour ces deux interrupteurs d'affichage. Sinon, ces quatre constats restent rouges.

---

## 3. Ce qui reste rouge (résumé)

> Tout ce qui relève du code est fait. Les points ci-dessous demandent une action humaine ou un geste guidé de ChatGPT : pas à pas dans [ALLUMAGES.md](ALLUMAGES.md) (section « Pour ChatGPT », lots A à J, redéploiements R0 à R5), [PROCEDURES_PREUVES.md](PROCEDURES_PREUVES.md) et [MESSAGES_SALONS.md](MESSAGES_SALONS.md).

1. **C1** : 15 commandes enregistrées (après fusion de #518).
2. **C2** : catalogue de défis vide.
3. **C3** : bots et GameNight sans Administrateur.
4. **C4, C5** : message du guide corrigé, salon de retours.
5. **A4** : branche de sauvegarde Neon juste avant l'annonce (6 h d'historique seulement).
6. **D2, D3** : alerte de panne ; décision de capacité (offres payantes ou plafond).
7. **E4** : séparer les secrets Preview / Production.
8. **F1 à F3** : tests humains.
9. **V3-02, V3-12, V3-15, V3-18** : décision sur `LAUNCH_TEXTS_ENABLED` et `NAV_TOWER_ENABLED`.

**Ordre conseillé** : A4 → E4 → C3 → (fusion #518) C1 → C2 → C4, C5 → D2, D3 → F1 à F3 → décision V3 → annonce.

---

## 4. Ajouts de la nuit du 24 novembre (code terminé)

- **Anti-abus** : plafonds d'XP (présence 3/jour, 10 soirées et 5 tournois par personne et par jour, votes, tournois), 2 h de jeu Steam par jour, votants éligibles après 3 jours, participants d'un défi d'équipe confirmés par le capitaine (3 récompenses d'équipe par jour au plus), quota de MP (20 par jour).
- **Notifications (lot 5)** : listes fermées des types de notification (`src/lib/notification-kinds.ts`) ; une combinaison inconnue ou interdite est refusée avant l'envoi.
- **Journal d'erreurs** serveur (30 jours) et page `/admin/erreurs`, migration `server_error_log` (appliquée, run vert).
- **PWA / iPhone** : icône Apple 180×180 opaque, icône maskable dédiée, aide à l'installation avant les notifications.
- **Vocabulaire** : plus de « Level up » ni de « deadline », « Qui prévenir ? » vide par défaut (garde `vocabulaire-visible.test.ts`).
- **Vercel** : seul `main` déploie (#577, #579), vérifié en production le 24/11 (voir A2).
- **Historique et accueil (production du 24/11)** : une soirée terminée reste dans l'historique 365 jours (la fenêtre de 7 jours ne vaut plus que pour la rétention et les annulées) ; le total de soirées de l'accueil n'est jamais inférieur au nombre de soirées terminées du serveur affiché (PR #600). **À vérifier par une lecture seule** si l'historique reste vide pour un compte : `SELECT "communityId", status, count(*) FROM "Session" GROUP BY 1, 2;` (sur quel serveur sont les 28 soirées ?) et si ce compte est créateur ou invité (l'historique n'affiche que les soirées dont on est créateur ou invité).
- **Ping du rôle de jeu (Q19)** : branché sur la création d'une soirée publique ou sur candidature (#601), opt-in seulement ; voir CAHIER_FINAL D09.
- **Mot « soirée »** : « session » remplacé partout où un joueur peut le lire (#598), avec garde de test.
- **Audit** : test d'accès d'un tiers non membre sur les délégations et limite d'écriture partagée sur calendrier, charte et import familial (#599).
