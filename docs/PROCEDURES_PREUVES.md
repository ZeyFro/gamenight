# Procédures de preuve : rendre vérifiable ce qui est codé ou fait côté Discord

Chaque section dit comment **prouver** un élément du [cahier final](CAHIER_FINAL.md) : prérequis, actions numérotées, résultat attendu, ce qu'il faut capturer, critère OK ou KO, retour arrière. Rédigé pour que ChatGPT ou Maxime puissent l'exécuter sans connaître le code. Les 17 éléments : C002, C003, C005, C010, C011, C045, C053, C056, C059, C093, C094, D01, D14, D15, D16, D18, D19. S'y ajoutent les six sections « Rendre vérifiable » du 30/11 : C109, C115, C123, C125, C127 et la section Discord A02 (action de ZeyFro), puis les neuf sections de preuve réelle du 1/12 : C017, C029, C043, C079, C086, C087, C089, D01 et D15.

**Règle de validation fonctionnelle** : une ligne passe au vert lorsque le résultat attendu est observé en Production et consigné dans le journal de [ALLUMAGES.md](ALLUMAGES.md) (date, compte, résultat, sans secret). Une capture aide à garder une trace, mais son archivage ne bloque pas un résultat directement observé. Les tests automatisés prouvent le code ; les essais réels prouvent le comportement du service.

## Règles communes

1. **Aucun secret** dans une capture, un message, une PR ou un document : jamais de jeton, de `CRON_SECRET`, de clé d'API, de chaîne de connexion. Une capture qui en montre un est refusée et refaite.
2. **Lecture seule par défaut.** Les requêtes SQL fournies sont toutes des `SELECT`, à lancer avec un accès en **lecture seule** à la base (console SQL du fournisseur de base, rôle en lecture seule). Aucune requête d'écriture n'est demandée dans ce document. Si personne d'autre n'a cet accès, c'est Maxime.
3. **Aucune écriture Discord, Vercel ou base** n'est faite par une procédure d'ici, sauf une **action humaine explicite et nommée** (par exemple « Maxime clique sur Redeploy »). Ne jamais lancer `--execute`, ni un `PUT` ou `DELETE`.
4. **Compte de test.** Quand une étape demande un membre, utiliser un compte Discord de test réel (jamais l'aperçu administrateur), membre actif du serveur The Tower et de la communauté GameNight. Pas de vraie notification Discord vers un tiers : les tests se font sur le compte de test.
5. **Journaux Vercel** : Vercel → projet → **Logs**, filtre **Request Path**, fenêtre de la **dernière heure seulement** (offre gratuite). Faire l'action, puis lire tout de suite.
6. **Captures** : image datée (date et heure visibles), nom du fichier `<Id>-AAAAMMJJ-HHMM.png`, rangée dans le dossier de preuves choisi par Maxime et citée dans le journal des allumages. Cacher les pseudos d'autres membres.
7. **Critère** : OK seulement si le **résultat attendu** est observé exactement ; sinon KO, noter l'écart observé, ne rien corriger à la main, prévenir Maxime.
8. **Retour arrière** : retirer la variable d'environnement concernée (ChatGPT, Vercel) et redéployer ; les données déjà écrites restent en base (aucune n'est dangereuse).

### Vote d'une preuve Tower : 1 votant distinct de l'auteur

Une preuve de défi Tower ne peut **jamais** être validée par son auteur. Règle du code (`src/lib/tower-challenge-voting.ts`, `TOWER_CHALLENGE_VOTE_QUORUM = 1`, décision de Maxime du 03/12/2026) :

- **Quorum : 1 votant distinct**, l'auteur du défi exclu (ainsi que les coéquipiers) ; un même membre ne compte qu'une fois. La validation est donc possible à **deux comptes** : l'auteur et un autre membre.
- **Sous le quorum à la clôture** (24 h) : le vote est **prolongé une seule fois de 24 h**. Encore sous le quorum à la fin de la prolongation : `NO_QUORUM`, défi **rejeté sans pénalité**, une seule resoumission autorisée. Aucun étage n'est attribué : le défi est « échu », ce n'est pas une validation manquée.
- **Avec le quorum** : approbations > rejets ⇒ preuve validée ; égalité ou majorité de rejets ⇒ rejetée.
- Donc **un seul vote ✅ d'un autre membre suffit** ; le vote de l'auteur est refusé (vérifié par `src/lib/tower-challenge-voting.test.ts` et `src/lib/tower-challenge-proof-rules.test.ts`).

### Requêtes SQL de lecture seule réutilisées

Remplacer `<ID_COMMUNAUTE>` par l'identifiant de la communauté The Tower (colonne `Community.id`, obtenu par `SELECT id, name, status FROM "Community" ORDER BY "createdAt";`).

- **Livraisons de notifications par état** (C003, C093, D19) :
  `SELECT "channel", "transport", "operation", "status", count(*) FROM "NotificationDelivery" GROUP BY 1,2,3,4 ORDER BY 1,2,3,4;`
- **Doublons d'envoi** (C003) : une même cible d'envoi (`targetSlot`) ne doit avoir qu'**un** `SEND` :
  `SELECT "targetSlot", count(*) FROM "NotificationDelivery" WHERE "operation" = 'SEND' GROUP BY 1 HAVING count(*) > 1;` : **0 ligne attendue**.
- **Livraisons en échec récentes** : `SELECT "channel", "operation", "status", "targetSlot" FROM "NotificationDelivery" WHERE "status" = 'FAILED' ORDER BY "sequence" DESC LIMIT 20;`

---

## C002 : expérience quotidienne depuis Discord (commandes, boutons, modales)

- **Ce qu'on prouve** : un membre fait son parcours Tower sans quitter Discord.
- **Tests existants** : `src/lib/discord-commands-manifest.test.ts` (manifeste et routage alignés), `src/lib/discord-tower-challenges.test.ts`, `src/lib/discord-interactions.test.ts`.
- **Prérequis** : les commandes sont enregistrées (`/aide` répond ; sinon voir [DISCORD_COMMANDES.md](DISCORD_COMMANDES.md), enregistrement par Maxime) ; `TOWER_CHALLENGES_ENABLED` vaut `true` et le drapeau communautaire est allumé ; compte de test membre actif.
- **Actions** :
  1. Dans le salon `commandes-bot`, taper `/aide`. Capturer la réponse (elle liste chaque commande et son état « actif » ou « en attente d'activation »).
  2. Taper `/tower defi`. Capturer la réponse (défi attribué ou défi en cours).
  3. Taper `/tower progression`. Capturer la réponse (étages gagnés, bouton ou consigne pour déposer la preuve).
  4. Taper `/tower classement`. Capturer la réponse.
  5. Vérifier qu'aucune réponse n'est publique par erreur : les réponses de ces commandes sont visibles du seul demandeur (« Visible uniquement par toi »).
- **Résultat attendu** : chaque commande répond en moins de 3 secondes (réponse différée « … réfléchit » puis résultat), en français, sans message d'erreur technique.
- **Critère OK** : les quatre réponses observées sont cohérentes et privées ; KO si « L'application ne répond pas », une réponse publique, ou un texte d'erreur brut.

**Observations en direct — 25/11/2026, compte Melah<3 (Régulars, The Tower).** Sous-tests passés : `/aide` liste les commandes ; `/tower defi` attribue une épreuve ; `/tower progression` renvoie la progression ; `/tower classement` affiche S3 et le classement ; les cinq réponses sont privées. Vérifications complémentaires : `/profil` renvoie le profil et `/boost` indique l'absence de boost ; le bouton « Déposer ma preuve » ouvre le formulaire avec les champs attendus, puis le formulaire est fermé sans envoi. Le test de `/tower defi` a créé une attribution pour Melah ; aucune preuve n'a été déposée.

**Verdict global C002 : ✅ Fait — essai fonctionnel en Production, 25/11/2026.** Melah (Régulars), membre réel de The Tower, a reçu en privé `/aide`, `/tower defi`, `/tower progression` et `/tower classement`. Le défi a été attribué, le bouton a ouvert le formulaire de preuve avec les champs attendus. L’essai couvre le parcours quotidien et l’interface de dépôt ; aucune preuve n’a été envoyée. L’ancienneté de trois jours et l’archivage d’une capture ne sont pas des conditions de fonctionnement.
- **Journal Vercel** (facultatif) : Request Path `/api/discord/interactions`, statuts 200 attendus.
- **Retour arrière** : sans objet (lecture seule pour `/aide`, `/tower classement` ; `/tower defi` attribue un défi au compte de test, sans conséquence).

## C003 : actions GameNight vers Discord sans doublon

- **Ce qu'on prouve** : un événement GameNight produit **un seul** message Discord, et une interaction Discord revient bien dans GameNight.
- **Carte publique** : une soirée PUBLIQUE est annoncée dans #🎮・soirées **dès sa création**, avant même le choix du jeu (la carte affiche alors « vote en cours ») ; une fois le vote terminé, la même carte est éditée et nomme le jeu retenu. Aucun jeu retenu n'est donc nécessaire pour que le message existe.
- **Tests existants** : `src/lib/notification-executor.integration.test.ts`, `src/lib/notification-delivery.integration.test.ts`, `src/lib/session-announce.integration.test.ts`.
- **Prérequis** : `NOTIFICATION_EXECUTOR_ENABLED=true`, jeton du bot présent côté serveur, tâche cron-job.org n° 1 `/api/cron/notification-executor` active ([ALLUMAGES.md](ALLUMAGES.md), « Pour ChatGPT »), annonces de soirées via le bot allumées (`DISCORD_BOT_SESSION_ANNOUNCE_ENABLED`, salon configuré).
- **Actions** :
  1. Avec le compte de test, créer une soirée de test sur le site (nom reconnaissable « TEST preuve C003 »).
  2. Attendre 2 minutes (cadence de l'executor).
  3. Capturer le salon d'annonces : **un seul** message pour cette soirée.
  4. Sur le site, modifier l'heure de la soirée ; attendre 2 minutes ; capturer : le **même** message est édité (pas de second message).
  5. Dans Discord, cliquer le bouton de participation du message ; vérifier sur le site que la participation apparaît.
  6. Lancer les requêtes SQL « Doublons d'envoi » et « Livraisons par état ».
  7. Supprimer la soirée de test sur le site.
- **Résultat attendu** : 1 message, édité et non dupliqué ; participation reflétée sur le site ; requête de doublons : **0 ligne** ; aucune livraison `FAILED` pour cette soirée.
- **Critère OK** : les quatre constats ci-dessus ; KO au moindre doublon ou échec.
- **Retour arrière** : retirer `NOTIFICATION_EXECUTOR_ENABLED` (l'executor ne réclame plus rien) ; supprimer la soirée de test.

## C005 : sept espaces et organisation du serveur (côté Discord)

- **Ce qu'on prouve** : les sept zones existent avec les salons du plan, sans toucher aux catégories protégées.
- **Référence** : [PLAN_SERVEUR_DISCORD.md](PLAN_SERVEUR_DISCORD.md) § 1 ; test `src/lib/tower-layout-dryrun.test.ts` ; outil `scripts/tower-discord-dryrun.mjs`.
- **Prérequis** : accès au serveur Discord (Maxime ou un modérateur) ; compte de test membre « Régulars ».
- **Actions** :
  1. Lancer l'inventaire **en lecture seule** : `node scripts/tower-discord-dryrun.mjs --live` depuis un poste de confiance où `DISCORD_BOT_TOKEN` et `DISCORD_BOT_GUILD_ID` sont fournis par un gestionnaire de secrets (jamais affichés ni passés en argument). Sinon, utiliser `GET /api/admin/tower-preflight` (administrateur connecté ; `TOWER_DISCORD_PREFLIGHT_ENABLED=true`).
  2. Capturer le résultat : écarts « à créer », « à corriger », « bloquants ».
  3. Avec le compte de test, parcourir le serveur et capturer la colonne des salons visibles : zones 1 à 4, 6 et 7 attendues (zone 5, `L'ASCENSION`, et zone 7 selon l'accès).
  4. Vérifier qu'aucun salon du staff n'est visible pour le compte de test.
- **Résultat attendu** : zéro écart bloquant ; les sept zones et leurs salons présents ; aucun salon staff visible.
- **Critère OK** : capture de l'inventaire sans écart bloquant + capture de la liste vue par le compte de test ; KO sinon (noter chaque salon manquant).
- **Retour arrière** : sans objet (lecture seule). Les créations manquantes se font à la main dans Discord, décision de Maxime.

## C010 : aucun nouveau rôle Discord permanent par étage

- **Ce qu'on prouve** : monter d'étage ne crée aucun rôle Discord.
- **Tests existants** : `src/lib/tower-etage-roles.test.ts`, `src/lib/tower-challenges.integration.test.ts`.
- **Prérequis** : accès en lecture au serveur Discord ; compte de test ; `TOWER_CHALLENGES_ENABLED=true`.
- **Actions** :
  1. Noter le nombre de rôles du serveur (Paramètres du serveur → Rôles) : capture « avant ».
  2. Faire gagner un étage au compte de test par la voie normale (défi puis validation) ou, à défaut, constater un étage déjà gagné.
  3. Recompter les rôles : capture « après ».
  4. Lancer l'inventaire des anciens rôles Étage (lecture seule) : `node scripts/audit-tower-etage-roles.mjs --check` (deux `GET`, aucune suppression possible dans ce script).
- **Résultat attendu** : le nombre de rôles n'a pas changé ; aucun rôle nommé « Étage N » n'a été créé.
- **Critère OK** : même nombre avant et après ; KO si un rôle apparaît.
- **Retour arrière** : sans objet.

## C011 : examen distinct des rôles techniques et historiques (côté Discord)

- **Ce qu'on prouve** : les rôles de prestige (Régulars, Irregular, Ranker, High Ranker) sont séparés des rôles techniques, staff, bots et historiques, et aucun grade ne porte de droit d'administration.
- **Référence** : [PLAN_SERVEUR_DISCORD.md](PLAN_SERVEUR_DISCORD.md) § 3 ; [PERMISSIONS_BOTS.md](PERMISSIONS_BOTS.md) ; [TOWER_ROLE_REVIEW.md](TOWER_ROLE_REVIEW.md).
- **Prérequis** : Maxime (droit de lire les rôles) ; l'inventaire local de [AUDIT_DISCORD.md](AUDIT_DISCORD.md).
- **Actions** :
  1. `node scripts/audit-discord-guild.mjs --guild-id <ID_DU_SERVEUR> --out .private-audit/discord` (lecture seule, jeton en mémoire uniquement ; le dossier `.private-audit/` n'est jamais commité ni envoyé).
  2. Dans le résultat, classer chaque rôle : prestige, technique, staff, bot, jeu, équipe, historique ; relever ceux qui ont **Administrateur**, **Gérer les rôles**, **Gérer les salons**, **Gérer les messages**.
  3. Capturer le tableau récapitulatif (sans identifiants de membres).
  4. Vérifier qu'aucun des quatre grades de prestige n'a l'un de ces droits.
- **Résultat attendu** : les quatre grades sans droit de gestion ; les rôles techniques regroupés et nommés ; liste des rôles historiques à revoir.
- **Critère OK** : tableau capturé et les quatre grades sans droit sensible ; KO sinon (noter le rôle fautif, ne rien modifier sans décision de Maxime).
- **Retour arrière** : sans objet (lecture seule).

## C020 : défi Tower à jeu exigé et bouton « Remplacer » (deux comptes)

- **Ce qu'on prouve** : `/tower-admin ajouter` accepte un jeu Steam exigé (`jeu:<appid>`), et un joueur qui n'a pas ce jeu voit sur `/tower` l'offre « Remplacer ce défi », limitée une fois et sans perte de quota ; le défi de remplacement a le même nombre d'étages.
- **Tests existants** : `src/lib/tower-challenge-replacement.integration.test.ts` (dont B06 : jeu exigé, offre « Remplacer »), `src/lib/tower-challenge-replacement.test.ts` (équivalence par `rewardFloors`, refus si le jeu est possédé).
- **Prérequis** : deux comptes Discord — un admin (commandes `/tower-admin`) et un joueur ; Tower et les défis allumés pour la communauté ; le joueur a lié Steam (bibliothèque lue pour savoir s'il possède le jeu) et possède au moins un jeu du serveur pour tirer un défi.
- **Actions** :
  1. Avec le compte admin, créer DEUX défis solo de même nombre d'étages, par exemple `etages:2` :
     - `/tower-admin ajouter titre:[TEST] C020 — jeu non possédé consigne:[TEST] Joue une partie du jeu demandé. etages:2 jeu:<appid Steam d'un jeu que le joueur NE possède PAS>` ;
     - `/tower-admin ajouter titre:[TEST] C020 — remplacement consigne:[TEST] Défi libre équivalent. etages:2` (sans `jeu:`, donc sans jeu exigé).
  2. Avec le compte joueur, lancer `/tower defi` (tirage aléatoire : relancer si l'autre défi sort), puis ouvrir `/tower`.
  3. Constater sur `/tower` : le défi affiché demande le jeu absent de la bibliothèque, le texte le nomme, et le bouton « Remplacer ce défi » apparaît.
  4. Cliquer « Remplacer ce défi » : le défi est remplacé par un défi actif de même `etages` (2), le quota n'est pas perdu, et un deuxième remplacement est refusé.
- **Résultat attendu** : bouton présent uniquement pour un jeu non possédé ; remplacement par un défi de même nombre d'étages ; une seule fois.
- **Critère OK** : les étapes 2 à 4 observées avec captures datées (nom du jeu, bouton, nouveau défi) ; KO si le bouton manque pour un jeu absent, apparaît pour un jeu possédé, ou si les étages changent.
- **Retour arrière** : supprimer les défis `[TEST] C020` depuis `/tower-admin`.

## C045 : saisons accessibles aux arrivants tardifs

- **Ce qu'on prouve** : un membre arrivé en cours de saison joue la saison courante, sans rattrapage ni blocage.
- **Tests existants** : `src/lib/tower-season-rules.test.ts`, `src/lib/tower-standings.test.ts`, `src/lib/tower-challenge-seasons.test.ts`.
- **Prérequis** : un compte membre arrivé après le début de la saison ; `TOWER_CHALLENGES_ENABLED=true`.
- **Actions** :
  1. Ouvrir le classement ou la page Tower avec le compte membre : vérifier la saison courante.
  2. Taper `/tower defi` et vérifier qu'un défi est attribué.
- **Résultat attendu** : saison en cours accessible, défi attribuable, aucune erreur « saison terminée » ou « inscription fermée ».
- **Critère OK** : le membre voit la saison actuelle et reçoit un défi. Le passage entre deux saisons relève du test C046.
- **Retour arrière** : sans objet.

## C053 : salons vocaux (côté Discord)

- **Ce qu'on prouve** : groupes de jeu, équipes, événements et vocaux temporaires fonctionnent sur le vrai serveur.
- **Tests existants** : `src/lib/session-space-plan.test.ts`, `src/lib/discord-team-space-queue.test.ts`, `src/lib/discord-team-space-runner.test.ts`, `src/lib/discord-team-space-service.test.ts` (créations par la file, jamais en direct).
- **Prérequis** : `SESSION_VISIBILITY_ENABLED=true` et `DISCORD_TEAM_SPACES_ENABLED=true` (lot D et E de [ALLUMAGES.md](ALLUMAGES.md)), `NOTIFICATION_EXECUTOR_ENABLED=true`, jeton du bot, salon des soirées, `communityTeamsEnabled`, permissions du bot « Gérer les salons » et « Gérer les rôles » (voir [PERMISSIONS_BOTS.md](PERMISSIONS_BOTS.md)).
- **Actions (équipe)** :
  1. Avec le compte de test, créer une équipe de test sur le site (nom « TEST preuve C053 »).
  2. Attendre 2 minutes ; capturer le **salon textuel privé et le salon vocal privé** créés, et le rôle d'équipe (visibles seulement du rôle).
  3. Requête : `SELECT "teamId", "channelId", "voiceChannelId", "roleId", "archived" FROM "DiscordTeamSpace" WHERE "communityId" = '<ID_COMMUNAUTE>' ORDER BY "createdAt" DESC LIMIT 5;` : une ligne pour l'équipe de test.
- **Actions (soirée)** :
  4. Créer une soirée de test dans 40 minutes, **privée ou sur candidature (jamais publique)**, avec au moins un invité ayant ACCEPTÉ, et la laisser en statut « Planifiée ». Conditions exactes du vocal privé à T-30 (code : `scheduleSessionSpaces` dans `session-space-queue.ts`, `provisionSessionSpace` dans `session-space-service.ts`), toutes requises :
     - interrupteurs : `SESSION_VISIBILITY_ENABLED=true`, `NOTIFICATION_EXECUTOR_ENABLED=true`, `DISCORD_BOT_TOKEN` ; sans l'un d'eux, le balayage répond `enabled:false` et rien n'est mis en file ;
     - salon : un salon des soirées configuré pour la communauté (`DISCORD_BOT_SESSION_CHANNEL_ID`, ou `CommunityChannelConfig` avec `COMMUNITY_CHANNELS_ENABLED`) et `DISCORD_BOT_GUILD_ID` ; sinon `not_configured`, aucun salon créé ;
     - visibilité : PRIVATE ou APPLICATION. Une soirée **PUBLIC n'a jamais de vocal ni de fil privés** (elle utilise les espaces communs) : c'est le cas du constat B09 du 30/11 ;
     - statut `SCHEDULED` (une soirée encore en vote, `VOTING`, n'en reçoit pas : il faut qu'un jeu soit retenu) ; au moins un invité ACTIF (une invitation non acceptée ne compte pas) ;
     - au moins 2 personnes à autoriser (créateur, coorganisateur, invités actifs, membres actifs de la communauté avec compte Discord ; avec places limitées, seulement les invités à place confirmée) : sinon `too_small` ;
     - date : entre T-30 min et T+6 h (heure murale de Paris) ; le balayage tourne dans `GET /api/cron/reminders` : sa cadence externe doit être inférieure à 30 min, sinon la fenêtre peut être ratée, et un jeu de dates trop proche (< 30 min à la création) est traité au premier passage suivant ;
     - visibilité Discord : le vocal est créé avec @everyone « Voir le salon » refusé et seuls les membres listés ont Voir, Se connecter et Parler ; il n'est donc visible que d'eux (aucun rôle créé) ; le bot doit avoir « Gérer les salons » et « Créer des fils privés » ;
     - preuve en base : `SELECT "sessionId","threadId","voiceChannelId","cleanedAt" FROM "SessionDiscordSpace" WHERE "sessionId"='<ID>';` (une ligne, vocal renseigné) ; la réponse du cron `reminders` contient `sessionSpaces.provisionQueued`.
     À T-30 min (cron passé + executor), capturer le fil privé et le vocal privé créés.
  5. Terminer la soirée ; vérifier que les espaces temporaires sont supprimés quand le vocal est vide.
- **Résultat attendu** : espaces créés **par la file** (aucun salon créé tant que l'executor n'a pas tourné), privés. À la dissolution uniquement, les deux salons enregistrés dans `DiscordTeamSpace` sont supprimés par identifiant ; jamais un salon préexistant, jamais par nom, jamais un rôle.
- **Critère OK** : captures 2, 4 et 5 conformes et ligne SQL présente ; KO sinon.
- **Retour arrière** : retirer les deux variables ; archiver l'équipe de test sur le site (les salons d'équipe sont renommés « archivé », jamais supprimés : nettoyage manuel par Maxime).

## C056 : rôles de prestige séparés des rôles techniques ; permissions sensibles vérifiées avant application

- **Tests existants** : `src/lib/tower-layout-permissions.test.ts`, `src/lib/tower-layout-dryrun.test.ts`.
- **Ce qu'on prouve** : le plan de permissions refuse toute permission sensible avant application.
- **Prérequis** : poste de confiance (lecture seule), aucune application de plan prévue.
- **Actions** :
  1. Lire le plan dans [PLAN_SERVEUR_DISCORD.md](PLAN_SERVEUR_DISCORD.md) § 3 (grades et droits).
  2. Lancer `node scripts/tower-discord-dryrun.mjs --inventory <inventaire.json> --strict` (hors ligne, aucun appel Discord ; l'inventaire vient de l'étape C011) et capturer la sortie : les écarts de permissions sensibles y sont listés comme bloquants et `--strict` sort en code 1 s'il en reste.
  3. Reprendre la liste des rôles de l'étape C011 et confirmer qu'aucun grade de prestige n'a de permission sensible.
- **Résultat attendu** : aucun grade avec Administrateur, Gérer les rôles, Gérer les salons, Gérer les messages, Exclure, Bannir.
- **Critère OK** : sortie capturée sans écart bloquant ; KO sinon.
- **Retour arrière** : sans objet (lecture seule).

## C059 : bot (commandes, boutons, menus, défis, preuves, votes, progression, événements, notifications), côté Discord

- **Ce qu'on prouve** : le parcours complet d'un défi sur le vrai serveur.
- **Tests existants** : `src/lib/discord-tower-challenges.test.ts`, `src/lib/tower-discord-votes.integration.test.ts`, `src/lib/tower-challenge-voting.test.ts`.
- **Prérequis** : lot B de [ALLUMAGES.md](ALLUMAGES.md) allumé (`TOWER_CHALLENGES_ENABLED`, `TOWER_DISCORD_ANNOUNCE_ENABLED`, `TOWER_DISCORD_VOTES_ENABLED`, salon des preuves), executor actif ; **deux** comptes de test : un auteur, un votant membre depuis au moins 3 jours.
- **Actions** :
  1. L'auteur tape `/tower defi` puis réalise le défi, puis `/tower progression` et dépose la preuve avec consentement de publication. Capturer.
  2. Dans le salon des preuves : le message public avec les boutons ✅ et ❌ et un fil de discussion. Capturer.
  3. Le votant clique ✅ (la preuve d'un autre) : le compteur de votants change, le message est **édité**. Capturer. L'auteur ne peut pas voter pour lui-même : tenter, capturer le refus.
  4. Attendre le résultat (quorum d'un votant distinct ou fin de délai) : message mis à jour, boutons retirés, étage crédité, MP de l'auteur envoyé par la file.
  5. `SELECT "status", count(*) FROM "NotificationDelivery" WHERE "channel" = 'DISCORD_DM' GROUP BY 1;` : aucun `FAILED` inexpliqué.
- **Résultat attendu** : parcours complet sans erreur ; un seul message par preuve ; étage crédité une seule fois.
- **Critère OK** : captures 1 à 4 conformes et SQL sans échec ; KO sinon.
- **Retour arrière** : retirer `TOWER_DISCORD_VOTES_ENABLED` (retour au vote sur le site) ; l'étage de test reste (sans conséquence).

**Essai ciblé en production — 25/11/2026, Melah<3 (Régulars)** : `/aide`, `/profil`, `/boost`, `/tower defi`, `/tower progression` et `/tower classement` ont répondu en privé et en français. Le bouton « Déposer ma preuve » a ouvert le formulaire (lien, code/description, consentement). Le formulaire a été fermé sans envoi ; aucun vote ni preuve n'a été soumis. Cela confirme seulement ces contrôles ciblés, pas le critère C059 : aucun défi n'a été réalisé, et les étapes de preuve publique, vote avec un second membre, résultat et requête SQL restent non vérifiées. Les captures de l'essai ne sont pas conservées dans le dépôt.

**Règle de l'échéance d'un vote de preuve (relevé 30/11/2026, code : `src/lib/tower-challenge-voting.ts`, `src/lib/tower-challenges.ts`)** :
- L'échéance se compte depuis le **dépôt de la preuve** (`submittedAt`, instant réel), pas depuis `/tower defi` ni l'attribution : `submittedAt` + 24 h.
- À l'échéance, aucun votant distinct (hors auteur et coéquipiers) = **une seule prolongation** : `voteExtendedAt` est posé, l'échéance devient `submittedAt` + 48 h et le message public est réédité avec la nouvelle heure. Toujours aucun votant à la fin = rejet sans pénalité (une resoumission, 48 h).
- Avec au moins 1 votant distinct : majorité stricte des ✅ = validé ; égalité ou majorité de ❌ = refusé. L'heure affichée est un horodatage Discord (`<t:epoch:f>`), donc l'heure locale du lecteur ; aucun décalage de fuseau côté code (`now()` = `Date.now()` réel, aucune conversion « horloge murale » dans ce chemin).
- Exemple chiffré : preuve déposée le 29/11 à 22:14 → échéance initiale 30/11 22:14 ; sans quorum, prolongée au 1/12 22:14, qui est l'affichage « 1 déc. 22:14 » constaté. Le « 30/11 22:36 » attendu venait de l'heure de `/tower defi` de Melah<3 le 29/11 à 22:36 (ligne C020) + 24 h : ce n'est pas l'heure de dépôt de la preuve. L'écart de 22 minutes n'est donc pas un bug de calcul ni de fuseau, mais une mauvaise base de départ ; la ligne de dépôt reste à confirmer avec `SELECT "submittedAt", "voteExtendedAt" FROM "TowerChallengeAttempt" WHERE status = 'SUBMITTED';` (attendu : `voteExtendedAt` = `submittedAt` + 24 h).

## C093 : écritures Discord par la file et l'executor, jamais en direct

- **Ce qu'on prouve** : aucune action GameNight n'écrit sur Discord sans passer par `NotificationEvent` / `NotificationDelivery`.
- **Tests existants** : `src/lib/write-surface-inventory.test.ts` (inventaire des surfaces d'écriture), `src/lib/discord-role-command.test.ts`, `src/lib/notification-executor.integration.test.ts`.
- **Prérequis** : lecture seule de la base ; accès aux journaux Vercel.
- **Actions** :
  1. Lancer `node scripts/inventory-write-surface.mjs --check=docs/LIVRAISON-BARRIERE.md` (lecture du code, aucun réseau) : la sortie doit dire que l'inventaire est à jour.
  2. Avec le compte de test, déclencher une écriture Discord (par exemple créer une soirée annoncée par le bot). Journal Vercel, Request Path de la route de création : **aucun appel direct** à l'API Discord dans la requête ; l'envoi apparaît ensuite dans les journaux de `/api/cron/notification-executor`.
  3. Requête « Livraisons par état » : une ligne `SENT` correspondante.
- **Résultat attendu** : l'écriture passe par la file ; la livraison est `SENT` après le passage de l'executor.
- **Critère OK** : étapes 1 à 3 conformes ; KO si un message part sans ligne de file.
- **Retour arrière** : sans objet.

## C094 : aucune IA ne valide une preuve ; récompenses cosmétiques

- **Ce qu'on prouve** : la validation d'une preuve est humaine (votes) ou mesurée (Steam), jamais par un modèle ; les récompenses sont cosmétiques.
- **Tests existants** : `src/lib/no-ai-validation.test.ts` (aucune dépendance ni appel à un service d'IA générative dans le code), `src/lib/tower-challenge-voting.test.ts`, `src/lib/tower-ranks.test.ts`.
- **Prérequis** : aucun.
- **Actions** :
  1. Lancer `npx vitest run src/lib/no-ai-validation.test.ts` : vert.
  2. Lire [TOWER_STEAM_AUTOVALIDATE.md](TOWER_STEAM_AUTOVALIDATE.md) : la mesure Steam est un calcul sur les compteurs Steam, avec fenêtre de doute et vote communautaire.
  3. Capturer la page `/tower` d'un compte de test : les récompenses affichées (titres, cadres) n'ont aucun effet de jeu.
- **Résultat attendu** : test vert, documentation conforme.
- **Critère OK** : test vert et capture ; KO si une dépendance d'IA apparaît (échec du test).
- **Retour arrière** : sans objet.

## D01 : scope OAuth `connections` demandé seulement avec consentement, facultatif

- **Tests existants** : `src/lib/discord-connections.test.ts`, `src/auth.connections.test.ts`.
- **Prérequis** : `DISCORD_CONNECTIONS_SCOPE_ENABLED=true`, compte de test, un compte Discord avec au moins une connexion liée (Steam, Xbox…).
- **Actions** :
  1. Connexion ordinaire avec le compte de test : sur l'écran d'autorisation de Discord, capturer les permissions demandées : **identify, email, guilds** seulement, **pas** « connexions ».
  2. Sur `https://gamenight-zeyfro.vercel.app/profil/parametres`, trouver l'encart d'import facultatif ; cliquer sur le bouton de consentement. L'écran d'autorisation Discord demande alors « connexions » : capturer.
  3. Refuser sur Discord : retour sur le site sans erreur et sans import. Capturer.
  4. Recommencer et accepter : les valeurs arrivent comme **suggestions** préremplies et modifiables. Capturer.
  5. Vérifier qu'aucun jeton n'est conservé : la table des suggestions n'a que les colonnes utilisateur, plateforme et valeur. Lecture seule : `SELECT "platform", count(*) FROM "PlatformConnectionSuggestion" GROUP BY 1;` (jamais de `SELECT *` affiché dans une capture).
- **Résultat attendu** : le scope n'est demandé qu'après le clic de consentement ; refus sans conséquence.
- **Critère OK** : captures 1 à 4 conformes ; KO si « connexions » est demandé à la connexion ordinaire.
- **Retour arrière** : retirer la variable ; les suggestions déjà importées restent modifiables.

## D14 : commande « Signaler » → ticket privé du staff, aucune sanction automatique, journalisé

- **Tests existants** : `src/lib/discord-report-command.test.ts`.
- **Prérequis** : `DISCORD_REPORT_COMMAND_ENABLED=true`, `DISCORD_REPORT_STAFF_CHANNEL_ID` posé, executor actif, bot dans le salon du staff, commande enregistrée ; compte de test membre actif.
- **Actions** :
  1. Un **autre** compte de test poste un message anodin « TEST signalement » dans un salon de test.
  2. Le compte signaleur : clic droit sur le message → Applications → **Signaler**. Capturer la réponse privée (« ton signalement a été transmis en privé au staff »).
  3. Dans le salon du staff, après 2 minutes : capturer le ticket (extrait du message, lien, aucune mention). Aucune sanction ni suppression n'a eu lieu : capturer le message d'origine toujours présent.
  4. Signaler une seconde fois le même message : réponse « déjà signalé ». Signaler son propre message : refus. Capturer.
  5. `SELECT "guildId", "channelId", "messageId", "excerpt", "ticketQueuedAt", "closedAt" FROM "ModerationReport" ORDER BY "createdAt" DESC LIMIT 5;` : une ligne avec `ticketQueuedAt` renseigné.
- **Résultat attendu** : ticket privé reçu, journal en base, aucune sanction automatique, doublon et auto-signalement refusés.
- **Critère OK** : captures 2 à 4 et ligne SQL ; KO sinon.
- **Retour arrière** : retirer `DISCORD_REPORT_COMMAND_ENABLED` ; le ticket de test peut être clos par le staff.

## D15 : boosters (rôle « Soutien de la Tour », badge, mur des soutiens, salons réservés, retrait automatique)

- **Tests existants** : `src/lib/booster-support.test.ts`.
- **Prérequis** : `DISCORD_BOOSTERS_ENABLED=true`, `NOTIFICATION_EXECUTOR_ENABLED=true`, bot avec « Gérer les rôles » et « Gérer les salons » ; tâche cron-job.org n° 14 (`/api/cron/booster-sync`, toutes les 30 minutes) ; un compte de test qui **booste réellement** le serveur (action humaine de Maxime, coût d'un boost Nitro : à décider ; à défaut, la preuve reste partielle).
- **Actions** :
  1. Maxime fait booster le serveur par le compte de test. Attendre le prochain passage de `booster-sync` (30 minutes au plus).
  2. Capturer : le rôle « Soutien de la Tour » **sans aucune permission** sur le compte de test ; le badge sur le profil du site ; la page `https://gamenight-zeyfro.vercel.app/soutiens` (compte de test affiché ; profils masqués exclus).
  3. Capturer les deux salons réservés (écrit et vocal) visibles du seul rôle.
  4. `SELECT "discordId", "boosting", "roleGranted", "since", "endedAt" FROM "BoosterSupport" WHERE "communityId" = '<ID_COMMUNAUTE>' ORDER BY "updatedAt" DESC LIMIT 5;`
  5. Retrait : fin du boost (ou retrait du boost par Maxime) ; après le passage suivant, le rôle est retiré ; `boosting` passe à faux et `endedAt` est renseigné.
- **Résultat attendu** : rôle attribué puis retiré automatiquement, jamais de permission, jamais d'XP ni d'avantage de jeu.
- **Critère OK** : captures 2, 3 et 5 + SQL ; KO sinon.
- **Retour arrière** : retirer `DISCORD_BOOSTERS_ENABLED` ; le rôle et les deux salons ne sont jamais supprimés par le code (nettoyage manuel si voulu).

## D16 : V2 (bot gateway permanent, rangs importés), documentation seulement

- **Ce qu'on prouve** : la V2 est **décrite** et **non** livrée ; rien ne l'active par erreur.
- **Preuve dans le dépôt** : [CAHIER_DES_CHARGES.md](CAHIER_DES_CHARGES.md) § 27.3 (ligne « v2 ») ; [CAHIER_FINAL.md](CAHIER_FINAL.md) ligne C101 (« feuille de route, après le lancement » : décision du 23/11/2026) ; `docs/CAHIER_FINAL.md` précise qu'aucun interrupteur n'existe ; `src/lib/v2-documentation-only.test.ts`.
- **Actions** :
  1. `npx vitest run src/lib/v2-documentation-only.test.ts` : vert.
  2. `grep -n "gateway permanent" docs/CAHIER_DES_CHARGES.md docs/CAHIER_FINAL.md` : les deux fichiers répondent et situent la V2 après le lancement.
  3. Le test vérifie aussi qu'aucun interrupteur ou client Riot/Hypixel n'existe, et que la seule passerelle du dépôt (vocale v1.1) s'identifie avec `GUILDS` + `GUILD_VOICE_STATES` (1 | 128). Comme aucun code ne demande `GUILD_MEMBERS` ni `GUILD_PRESENCES`, même une case activée dans le portail ne fournirait aucune donnée à l'application : la capture du portail n'est plus bloquante pour cette V2 non livrée.
- **Résultat attendu** : documentation cohérente ; test vert ; aucune intention privilégiée demandée par le code.
- **Critère OK** : étapes 1 à 3 ; KO si un interrupteur V2, un import Riot/Hypixel ou un intent privilégié apparaît.
- **Retour arrière** : sans objet.

## D18 : rappel : suppression des 134 rôles Étage avant la création automatique de rôles (action manuelle)

- **Tests existants** : `src/lib/tower-etage-roles.test.ts`.
- **Prérequis** : Maxime ; `DISCORD_ROLE_AUTOCREATE_ENABLED` **éteint** tant que la suppression n'est pas faite ([DISCORD_ROLE_AUTOCREATE.md](DISCORD_ROLE_AUTOCREATE.md)).
- **Actions** :
  1. Inventaire en lecture seule : `node scripts/audit-tower-etage-roles.mjs --check` (aucune suppression possible). Capturer le nombre de rôles Étage et leurs dépendances (salons qui les citent).
  2. **Action humaine de Maxime dans Discord** : supprimer les rôles Étage un lot à la fois, après avoir vérifié qu'aucun salon n'en dépend. Capturer le compteur de rôles avant et après.
  3. Relancer l'inventaire : 0 rôle Étage ; total de rôles du serveur sous 200 (alerte à 80 % de 250 : [DISCORD_ROLE_AUTOCREATE.md](DISCORD_ROLE_AUTOCREATE.md)).
  4. Seulement ensuite, ChatGPT peut allumer `DISCORD_ROLE_AUTOCREATE_ENABLED` (lot G).
- **Résultat attendu** : zéro rôle Étage, marge de rôles suffisante.
- **Critère OK** : inventaire à 0 ; KO s'il reste des rôles ou si le total est trop haut.
- **Retour arrière** : un rôle supprimé ne se restaure pas : c'est pourquoi l'inventaire des dépendances précède la suppression.

## D19 : tous les interrupteurs éteints par défaut ; écritures Discord par la file et l'executor

- **Tests existants (preuve dans le dépôt)** : `src/lib/flags-default-off.test.ts` (tous les `*_ENABLED` sont éteints par défaut), `src/lib/env-example-no-secrets.test.ts`, `src/lib/claude-md-switches.test.ts`, `src/lib/discord-role-command.test.ts`, `src/lib/notification-executor.integration.test.ts`, `src/lib/write-surface-inventory.test.ts`.
- **Prérequis** : Vercel en lecture pour la liste des variables ; le relevé du 25/11 est consigné dans [ALLUMAGES.md](ALLUMAGES.md) et en tête de [CAHIER_FINAL.md](CAHIER_FINAL.md).
- **Actions** :
  1. `TEST_DATABASE_URL=… npx vitest run src/lib/flags-default-off.test.ts src/lib/notification-executor.integration.test.ts src/lib/discord-role-command.test.ts src/lib/write-surface-inventory.test.ts --maxWorkers=1` : 61 tests verts.
  2. Le test d'intégration exécute le cycle réel file → réservation → appel Discord simulé → `SENT`, ainsi que la concurrence, les reprises et les refus ; l'inventaire vérifie qu'aucune route ou action n'importe un exécuteur ou un adaptateur REST en direct.
  3. La liste Vercel du 25/11 (15 variables `*_ENABLED` allumées, toutes rattachées aux lots du journal) sert de référence ; toute variable inconnue reste un KO lors d'un prochain relevé.
- **Résultat attendu** : principe statique prouvé ; seuls les interrupteurs des lots allumés sont présents.
- **Critère OK** : 61 tests verts et liste Vercel conforme au journal ; KO si une variable inconnue est allumée. **C093 reste la preuve séparée d'une écriture réelle en Production**, pas ce principe.
- **Retour arrière** : retirer la variable fautive et redéployer.

---

## C109 : règlement et validation d'accès (rôle Régulars)

- **Ce qu'on prouve** : un vrai nouveau membre lit le règlement, obtient le rôle **Régulars** par le mécanisme de validation, accède aux salons prévus et à aucun salon staff, sans pouvoir écrire dans `#règlement`.
- **Preuves dans le dépôt** : [PLAN_SERVEUR_DISCORD.md](PLAN_SERVEUR_DISCORD.md) § 1 (droits par zone) et § 4.3 (le rôle Régulars existant est celui du règlement, ne pas en créer un second ; YAGPDB = validation du règlement, § 6) ; message publié de `#règlement` dans [MESSAGES_SALONS.md](MESSAGES_SALONS.md) ; C118 suit le panneau YAGPDB.
- **Comptes nécessaires** : un **compte Discord neuf** (jamais membre du serveur, pas administrateur) pour le parcours réel ; ZeyFro (accès aux rôles et aux permissions) pour vérifier le rôle attribué ; le compte de test habituel n'est pas utilisable ici (il a déjà Régulars).
- **Actions** :
  1. Depuis une fenêtre de navigation privée, ouvrir l'invitation officielle du site (bouton Discord de l'accueil ou lien DISBOARD) avec le compte neuf. Capturer l'arrivée sur `#bienvenue`.
  2. Lire `#règlement` en entier, puis valider le règlement par le mécanisme affiché (bouton ou réaction YAGPDB). Capturer l'écran de validation et sa confirmation.
  3. ZeyFro : Paramètres du serveur → **Membres**, rechercher le compte neuf et capturer son rôle **Régulars**. Relever aussi le temps écoulé depuis la validation.
  4. Avec le compte neuf, parcourir la colonne des salons : zones 1 à 4 et 6 visibles, `#rankers` et tout salon staff invisibles. Capturer la liste des salons.
  5. Essayer d'écrire dans `#règlement` : l'envoi doit être refusé (permission « Envoyer des messages » absente). Capturer le refus.
  6. Taper `/aide` dans `#commandes-bot` : la réponse arrive en privé (« Visible uniquement par toi »). Capturer.
- **Résultat attendu** : rôle Régulars obtenu automatiquement après validation ; zones 1 à 4 et 6 visibles ; aucun salon staff ; écriture refusée dans `#règlement` ; `/aide` répond en privé.
- **Ce qui prouve ✅ / 🟡 / ❌** : **✅** si les six constats sont observés et capturés (rôle, zones, absence de salons staff, refus d'écriture, `/aide` privé, date et compte notés). **🟡** si le rôle est obtenu mais qu'un contrôle manque (par exemple la vérification ZeyFro du rôle, ou le refus d'écriture non testé). **❌** si le rôle n'est pas attribué, si un salon staff est visible, ou si le compte peut écrire dans `#règlement`.
- **Retour arrière** : retirer le rôle Régulars au compte neuf et le retirer du serveur (action humaine de ZeyFro).
- **BLOC ETAT à renvoyer** (recopier tel quel, en remplaçant les valeurs observées) :

  ```
  | C109 | Règlement et validation d'accès : vérifier le rôle Régulars, tester comme un vrai nouveau… | CAHIER_FINAL + RECETTE_61 | ✅ | <JJ/MM/AAAA> | Testeur navigateur | <compte neuf> | Rôle Régulars obtenu après validation du règlement (YAGPDB) ; zones 1 à 4 et 6 visibles, aucun salon staff, écriture refusée dans #règlement, /aide répondu en privé ; captures datées | — |
  ```

## C115 : une seule source pour les étages (arrêt de l'attribution Atlas)

- **Ce qu'on prouve** : les étages The Tower ne viennent plus que de GameNight (défi déposé puis voté) ; Atlas n'en attribue plus, et un gain d'étage ne crée aucun rôle Étage.
- **Preuves dans le dépôt** : [TOWER_ATLAS_ARRET.md](TOWER_ATLAS_ARRET.md) (audit préalable, plan de pause sans retrait des rôles, retour arrière) ; [PLAN_SERVEUR_DISCORD.md](PLAN_SERVEUR_DISCORD.md) décisions § 26 (rangs calculés dans l'app uniquement) ; C119 couvre la préparation.
- **Comptes nécessaires** : ZeyFro (journal d'audit, intégrations, rôles) ; le compte de test membre (défi et progression). Aucun droit d'écriture demandé.
- **Actions** :
  1. ZeyFro : **Paramètres du serveur → Intégrations → Atlas** : relever l'état de l'attribution automatique (active, en pause, ou absente) et capturer l'écran (sans jeton ni URL secrète).
  2. **Paramètres du serveur → Rôles** : compter les rôles « Étage N » restants et capturer la liste. Les rôles peuvent rester (C115 ne les supprime pas) : c'est leur **attribution** qui doit être arrêtée.
  3. **Journal d'audit** → filtre « Membre mis à jour » (rôles) sur les **7 derniers jours** : relever chaque ajout d'un rôle Étage et son auteur (Atlas, autre bot, humain). Capturer le journal.
  4. Avec le compte de test : `/tower progression` puis `/profil` — les étages affichés correspondent à ceux validés dans GameNight. Capturer.
  5. Faire gagner un étage au compte de test par la voie normale (preuve déposée, vote validé) ; recompter les rôles du serveur et relire le journal d'audit. Capturer avant/après.
- **Résultat attendu** : aucune attribution d'étage par Atlas sur la période ; le compte de test voit ses étages GameNight ; aucun rôle Étage n'est ajouté après le gain ; les rôles Étage existants ne sont pas supprimés par cette procédure.
- **Ce qui prouve ✅ / 🟡 / ❌** : **✅** si l'état Atlas est capturé **et** que le journal ne montre aucune attribution Atlas sur 7 jours **et** qu'un gain d'étage n'ajoute aucun rôle. **🟡** si tout est conforme mais que l'état d'Atlas n'est pas lisible dans les intégrations (« aucun événement récent » n'est pas une preuve d'arrêt, cf. TOWER_ATLAS_ARRET.md). **❌** si une attribution Atlas apparaît dans le journal ou si Atlas est encore actif.
- **Retour arrière** : sans objet (lecture seule ; aucun rôle retiré).
- **BLOC ETAT à renvoyer** :

  ```
  | C115 | Pas de deux sources concurrentes (arrêt de l'attribution d'étages d'Atlas) | CAHIER_FINAL + RECETTE_61 | ✅ | <JJ/MM/AAAA> | ZeyFro + testeur | <compte de test> | Atlas en pause (capture Intégrations) ; journal d'audit sur 7 jours sans attribution de rôle Étage par Atlas ; un gain d'étage validé dans GameNight n'ajoute aucun rôle ; captures datées | — |
  ```

## C123 : anti-raid, anti-spam et contrôle des bots et applications

- **Ce qu'on prouve** : le serveur a des protections actives contre le raid et le spam, et tous les bots/applications présents sont connus, listés et sans droit excessif.
- **Preuves dans le dépôt** : [PERMISSIONS_BOTS.md](PERMISSIONS_BOTS.md) (droits attendus par bot) ; [GUIDE_MODERATION.md](GUIDE_MODERATION.md) (qui peut quoi, escalade) ; [AUDIT_DISCORD.md](AUDIT_DISCORD.md) (inventaire) ; C005/C056 excluent les droits sensibles pour les grades.
- **Comptes nécessaires** : ZeyFro (paramètres, journal d'audit, intégrations) ; le compte de test membre pour l'essai anti-spam (prévoir qu'il peut être exclu temporairement).
- **Actions** :
  1. **Paramètres du serveur → Sécurité** (ou « Modération » selon l'interface) : relever le niveau de vérification, le filtrage du contenu médias explicites et l'exigence de 2FA pour la modération. Capturer.
  2. **Paramètres du serveur → AutoMod** : relever chaque règle active (spam, mots interdits, mentions massives), son déclencheur et son action (bloquer, alerter, exclure). Capturer la liste complète.
  3. **Paramètres du serveur → Intégrations** : lister les bots et applications, leurs commandes, et signaler tout bot inconnu ou portant **Administrateur**. Recouper avec [PERMISSIONS_BOTS.md](PERMISSIONS_BOTS.md). Capturer.
  4. **Journal d'audit** → filtres « Bot ajouté » et « Commande d'application » sur 30 jours : relever les ajouts et les auteurs. Capturer.
  5. Essai contrôlé : avec le compte de test, envoyer 5 messages identiques en moins de 10 secondes dans un salon de test. Noter la réaction (message supprimé, alerte AutoMod, exclusion temporaire) et capturer. Attendre la fin de l'éventuelle exclusion avant de continuer.
- **Résultat attendu** : vérification et filtrage réglés, au moins une règle AutoMod active, aucun bot inconnu avec Administrateur, et une réaction observée au spam.
- **Ce qui prouve ✅ / 🟡 / ❌** : **✅** si les cinq constats sont capturés, essai anti-spam compris. **🟡** si les réglages sont présents mais que l'essai anti-spam n'a rien déclenché (noter la règle et son seuil : le test peut être trop faible). **❌** si un bot inconnu a Administrateur, si aucune protection n'est réglée, ou si le spam passe sans réaction.
- **Retour arrière** : ne rien modifier sans décision de Maxime ; si le compte de test a été exclu, attendre la fin de l'exclusion (aucune action requise).
- **BLOC ETAT à renvoyer** :

  ```
  | C123 | Protection anti-raid, anti-spam serveur et contrôle des bots et applications | CAHIER_FINAL + RECETTE_61 | ✅ | <JJ/MM/AAAA> | ZeyFro + testeur | ZeyFro + <compte de test> | Niveau de vérification et filtrage réglés, règles AutoMod actives et action observée sur un spam de test ; intégrations recoupées avec PERMISSIONS_BOTS.md, aucun bot inconnu administrateur ; captures datées | — |
  ```

## C125 : exigences générales (testable, documenté, vérifiable, mobile, isolé)

- **Ce qu'on prouve** : une exigence du cahier est **testable** (un test la couvre), **documentée** (une procédure permet de la vérifier), **mobile** (les pages tiennent à 390 px) et **sans effet sur les autres communautés**.
- **Preuves dans le dépôt** : `src/lib/etat-compteur.test.ts` (les compteurs d'ETAT.md sont recalculés, pas saisis) ; ce fichier même (procédures) ; `src/lib/community-scope.test.ts` et `src/lib/community-scoped-client.ts` (modèles isolés par communauté) ; `src/components/touch-targets.test.ts` (cibles ≥ 44 px).
- **Comptes nécessaires** : un membre de la communauté A (isolé), ZeyFro (pour connaître l'identifiant de la communauté B). Aucun droit d'écriture.
- **Actions** :
  1. Lancer `npm run etat:compteur` puis `npx vitest run src/lib/etat-compteur.test.ts` : la ligne « Compteurs » se recalcule et le test passe. Capturer la sortie.
  2. Ouvrir ce fichier et retrouver la procédure de l'élément contrôlé (par exemple C109) : la preuve est documentée, pas seulement codée.
  3. À 390 px de large (outils de développement du navigateur), ouvrir `/`, `/classement` et `/profil/personnalisation` : aucun défilement horizontal, aucun texte coupé, cibles tactiles ≥ 44 px. Capturer les trois pages.
  4. Avec le compte de la communauté A, appeler `/classement?communaute=<id de la communauté B>` : refus (404 ou redirection), aucune donnée de B affichée. Capturer.
  5. Lancer `npx vitest run src/lib/community-scope.test.ts src/components/touch-targets.test.ts` : vert. Capturer.
- **Résultat attendu** : compteurs recalculés, procédure trouvée, trois pages mobiles sans débordement, accès inter-communautés refusé, tests verts.
- **Ce qui prouve ✅ / 🟡 / ❌** : **✅** si les cinq étapes sont observées. **🟡** si un contrôle manque (typiquement l'isolation entre deux communautés réelles, faute d'une seconde communauté de test). **❌** si une page déborde à 390 px, si une donnée d'une autre communauté est visible, ou si le test d'isolation échoue.
- **Retour arrière** : sans objet (lecture seule, aucune donnée modifiée).
- **BLOC ETAT à renvoyer** :

  ```
  | C125 | Exigences générales (testable, documenté, vérifiable, mobile, sans effet sur les autres c… | CAHIER_FINAL + RECETTE_61 | ✅ | <JJ/MM/AAAA> | Freebuff + testeur | <compte communauté A> | Compteurs recalculés par `npm run etat:compteur` et test vert ; procédure de preuve documentée ; /, /classement et /profil/personnalisation sans débordement à 390 px ; accès à ?communaute=<B> refusé ; captures datées | — |
  ```

## C127 : développement communautaire (soirées hebdomadaires, créateurs, partenariats, réseaux)

- **Ce qu'on prouve** : la communauté vit par elle-même — au moins une soirée par semaine, plusieurs créateurs (pas seulement le staff), des partenariats tracés et des réseaux sociaux tenus.
- **Preuves dans le dépôt** : page `/sessions` et `/calendrier` (soirées créées par les membres) ; [LANCEMENT_DISCORD.md](LANCEMENT_DISCORD.md) et [MESSAGES_LANCEMENT.md](MESSAGES_LANCEMENT.md) (annonces de lancement) ; `/profil/historique` pour l'activité par joueur.
- **Comptes nécessaires** : ZeyFro (accès aux annonces et aux comptes officiels) ; un membre non staff ayant créé une soirée sur la période.
- **Actions** :
  1. Relever sur **4 semaines** les soirées terminées sur `/sessions` (date, jeu, organisateur). Capturer le tableau ou la liste.
  2. Dans Discord, `/soiree liste` : vérifier que les mêmes soirées existent et qu'au moins une par semaine a été annoncée dans `#annonces-gamenight`. Capturer.
  3. Compter les **organisateurs distincts** sur la période : au moins deux, dont au moins un membre non staff. Capturer les profils concernés (pseudos masqués si besoin).
  4. Partenariats : relever dans `docs/` les partenariats annoncés, puis vérifier pour chacun une trace publique (message dans `#annonces`, page ou publication). Capturer la trace ; si aucun partenariat n'existe, l'écrire explicitement (c'est un écart, pas une preuve).
  5. Réseaux sociaux : relever les comptes officiels et la date de leur dernière publication ; capturer.
- **Résultat attendu** : ≥ 1 soirée par semaine sur 4 semaines, ≥ 2 organisateurs distincts (dont un non staff), partenariats tracés ou absence documentée, réseaux sociaux actifs.
- **Ce qui prouve ✅ / 🟡 / ❌** : **✅** si les cinq constats sont observés sur toute la période. **🟡** si l'activité est réelle mais qu'un volet manque (souvent les partenariats ou les réseaux) : l'écart est noté, la ligne reste partielle. **❌** si moins d'une soirée par semaine, un seul organisateur, ou aucune trace publique.
- **Retour arrière** : sans objet (lecture seule).
- **BLOC ETAT à renvoyer** :

  ```
  | C127 | Développement communautaire (soirées hebdomadaires, créateurs, partenariats, réseaux soci… | CAHIER_FINAL + RECETTE_61 | ✅ | <JJ/MM/AAAA> | ZeyFro + testeur | ZeyFro + <membre organisateur> | <N> soirées sur 4 semaines (≥ 1/semaine), <N> organisateurs distincts dont un non staff ; partenariats et réseaux relevés avec leur dernière publication ; captures datées | <écart éventuel> |
  ```

## A02 : #bienvenue — retirer les messages de départ Koya (action de ZeyFro)

- **Ce qu'on prouve** : `#bienvenue` ne montre plus les messages de départ « Koya » (visibles des Régulars), et le salon reste en **lecture seule** pour les membres, avec un message d'accueil présent.
- **Preuves dans le dépôt** : message d'accueil prévu dans [MESSAGES_SALONS.md](MESSAGES_SALONS.md) § 👋 bienvenue ; droits de la zone 1 dans [PLAN_SERVEUR_DISCORD.md](PLAN_SERVEUR_DISCORD.md) § 1 (« Lecture pour tous, écriture staff/bots seulement ») ; relevé A02 d'ETAT.md (« messages de départ Koya encore présents »).
- **Comptes nécessaires** : ZeyFro (droits de gestion des messages ; **c'est lui qui agit**, aucune automatisation) ; un membre non staff (compte de test) pour vérifier la lecture seule.
- **Actions** (action humaine explicite, aucune requête API du dépôt) :
  1. ZeyFro ouvre `#bienvenue` et fait défiler l'historique. Repérer les messages de départ dont l'auteur est **Koya** (« a quitté le serveur »). Capturer **avant** (pseudos d'autres membres masqués).
  2. Pour chacun : clic droit → **Supprimer le message**, en confirmant. Ne rien supprimer d'autre (surtout pas le message d'accueil ni les messages de membres).
  3. Paramètres du salon → **Permissions** : pour `@everyone` et pour **Régulars**, « Voir le salon » autorisé, « Envoyer des messages » refusé ; staff et bots conservent l'écriture. Capturer.
  4. Avec le compte de test membre, ouvrir `#bienvenue` : le salon est lisible, l'envoi est refusé. Capturer le refus.
  5. ZeyFro recharge `#bienvenue` et capture **après** : plus aucun message de départ Koya, message d'accueil toujours présent. Publier ou vérifier le message d'accueil de [MESSAGES_SALONS.md](MESSAGES_SALONS.md) § 👋 bienvenue si le salon est vide.
- **Résultat attendu** : zéro message de départ Koya, salon lisible mais non inscriptible pour les membres, message d'accueil présent.
- **Ce qui prouve ✅ / 🟡 / ❌** : **✅** si les captures avant/après montrent la disparition des messages **et** le refus d'écriture du compte de test. **🟡** si les messages sont supprimés mais que les permissions n'ont pas été revérifiées (ou l'inverse). **❌** s'il reste un message Koya, si le salon est vide, ou si un membre peut écrire.
- **Retour arrière** : un message supprimé ne se restaure pas ; ne supprimer que les messages Koya, jamais ceux des membres. Les permissions se rétablissent dans le même écran (Paramètres du salon → Permissions).
- **BLOC ETAT à renvoyer** :

  ```
  | A02 | #bienvenue vide pour Régulars, messages Koya de départ | AUDIT_VISUEL_20261123 | ✅ | <JJ/MM/AAAA> | ZeyFro | ZeyFro + <compte de test> | Messages de départ Koya supprimés (captures avant/après) ; #bienvenue lisible par Régulars mais écriture refusée au compte de test ; message d'accueil présent | — |
  ```

---

## Tableau récapitulatif

| Id | Section | Qui | Preuve dans le dépôt | Preuve à capturer |
| --- | --- | --- | --- | --- |
| C002 | C002 | Maxime | `discord-commands-manifest.test.ts` | Captures `/aide`, `/tower …` |
| C003 | C003 | ChatGPT + Maxime | `notification-executor.integration.test.ts` | Soirée de test, SQL doublons |
| C005 | C005 | ChatGPT + Maxime | `tower-layout-dryrun.test.ts` | Inventaire et vue du compte de test |
| C010 | C010 | Maxime | `tower-etage-roles.test.ts` | Compte de rôles avant/après |
| C011 | C011 | Maxime | : | Tableau des rôles |
| C020 | C020 | ChatGPT + Maxime | `tower-challenge-replacement.integration.test.ts` | Deux comptes, bouton « Remplacer », même nombre d'étages |
| C045 | C045 | Maxime | `tower-season-rules.test.ts` | `/tower` d'un arrivant, 1ᵉʳ décembre |
| C053 | C053 | ChatGPT + Maxime | tests des espaces | Salons d'équipe et de soirée |
| C056 | C056 | Maxime | `tower-layout-permissions.test.ts` | Sortie du diff |
| C059 | C059 | ChatGPT + Maxime | tests des votes Discord | Parcours d'un défi |
| C093 | C093 | ChatGPT | `write-surface-inventory.test.ts` | Inventaire, SQL de la file |
| C094 | C094 | Maxime | `no-ai-validation.test.ts` | Test vert |
| D01 | D01 | Maxime | `discord-connections.test.ts` | Écrans d'autorisation |
| D14 | D14 | Maxime | `discord-report-command.test.ts` | Ticket du staff |
| D15 | D15 | Maxime | `booster-support.test.ts` | Boost réel (décision de coût) |
| D16 | D16 | Maxime | documentation | Portail développeur |
| D18 | D18 | Maxime | `tower-etage-roles.test.ts` | Inventaire à 0 |
| D19 | D19 | ChatGPT | `env-example-no-secrets.test.ts` | Liste Vercel |
| C109 | C109 | Testeur + ZeyFro | — | Parcours d'un compte neuf jusqu'à Régulars |
| C115 | C115 | ZeyFro + testeur | — | Intégrations Atlas, journal d'audit |
| C123 | C123 | ZeyFro + testeur | — | Sécurité, AutoMod, intégrations, spam test |
| C125 | C125 | Freebuff + testeur | `etat-compteur.test.ts`, `community-scope.test.ts`, `touch-targets.test.ts` | Compteurs, 390 px, isolation |
| C127 | C127 | ZeyFro + testeur | — | 4 semaines de soirées, partenariats, réseaux |
| A02 | A02 | ZeyFro | — | `#bienvenue` avant/après, refus d'écriture |

---

## Sections du 1er décembre : C017, C029, C043, C079, C086, C087, C089, D01, D15

Ces neuf éléments ont déjà leur code et leurs tests. Ce qui manque est un **résultat observé en Production**, pas une correction. Chaque bloc donne le compte requis, les pages, l'action, le résultat attendu et la preuve à rendre.

**Ce qu'un test local prouve et ne prouve pas** : les tests unitaires ci-dessous ont été exécutés le 1/12/2026 (`npx vitest run` sur 9 fichiers, **93 tests verts**). Ils prouvent la logique pure (libellés, permissions construites, états, lecture des données). Ils ne prouvent ni un appel Discord réel, ni une écriture en base, ni un affichage navigateur : c'est exactement ce que la preuve réelle ajoute. Les fichiers `*.integration.test.ts` demandent une base Postgres jetable (`npm run test:postgres`) et n'ont **pas** pu être lancés ici (ni Docker, ni `psql` dans cet environnement).

### C017 : défi d'équipe quotidien automatique, éligibilité et anti-abus

- **Compte requis** : Melah<3 (membre actif) et ZeyFro (admin) ; communauté The Tower.
- **Pages / lieux** : `/tower` → onglet du défi du jour ; Discord `commandes-bot` pour `/tower defi`.
- **Actions** : 1) Melah<3 ouvre `/tower` et lit le défi quotidien affiché. 2) Elle tape `/tower defi` : la réponse doit citer **le même** défi. 3) ZeyFro lance la requête SQL de lecture des attributions du jour.
- **Attendu** : un seul défi par membre et par jour ; le même défi côté page et côté Discord ; aucune deuxième attribution le même jour même après rechargement ou nouvelle commande.
- **Preuve à rendre** : capture datée de `/tower` + réponse Discord + sortie SQL (une ligne par membre et par jour, aucun doublon).
- **KO si** : deux défis différents le même jour pour le même membre, ou aucun défi alors que la synchronisation du matin est passée.
- **Laisse hors périmètre** : l'anti-abus multi-comptes (règle de modération, pas de code ici).

### C029 : animations (réussites marquantes, exploits, distinctions humoristiques, résultats)

- **Compte requis** : ZeyFro (admin) ; un défi validé récent est nécessaire.
- **Pages / lieux** : `/` (bloc « À la une » / temps forts) et `/saisons`.
- **Actions** : 1) après un défi validé, ouvrir `/` et lire le bloc des temps forts. 2) Ouvrir `/saisons` et vérifier que l'exploit figure au récapitulatif de la semaine. 3) Recharger deux fois : le même exploit ne doit pas apparaître deux fois.
- **Attendu** : l'exploit réel s'affiche sur `/` (ou l'état vide explicite s'il n'y a rien), une seule fois, avec le bon pseudo et la bonne date.
- **Preuve à rendre** : capture datée de `/` montrant l'exploit **et** le défi correspondant dans `/tower`.
- **Tests locaux verts** : `community-highlights.test.ts` (11), `community-highlights.authorization.test.ts` (1).
- **Tests non lancés ici** : `community-highlights.integration.test.ts`, `tower-weekly-recap.integration.test.ts` (Postgres requis).

### C043 : tournois (inscriptions, règles, participants, résultats, annonces, classement)

- **Compte requis** : organisateur (ZeyFro) + deux inscrits (Melah<3 et un compte de test).
- **Pages / lieux** : `/tournois`, la page d'un tournoi, Discord `#tournois`.
- **Actions** : 1) l'organisateur crée un tournoi de test et publie les règles. 2) Les deux inscrits s'inscrivent depuis la page. 3) L'organisateur saisit un résultat. 4) Consulter le classement et le fil Discord.
- **Attendu** : inscriptions visibles des deux côtés, règles publiées dans le fil, classement mis à jour après le résultat, une seule annonce par événement (pas de doublon).
- **Preuve à rendre** : captures datées (page d'inscription, fil Discord, classement) + absence de doublon dans le fil.
- **Tests locaux verts** : `discord-tournament-commands.test.ts`, `discord-tournament-rsvp.test.ts` (3), `discord-tournament-autocomplete.test.ts` (6).
- **Test non lancé ici** : `tournament-c043.integration.test.ts` (Postgres requis) — il couvre inscriptions, résultats, classement et XP côté GameNight, **pas** les annonces Discord réelles.

### C079 : validation automatique Steam, repli sur le vote, « Signaler un doute »

- **Compte requis** : ZeyFro (Steam lié, bibliothèque publique) ; Melah<3 pour voter.
- **Prérequis** : commandes réenregistrées ; un défi **mesurable** attribué (`/tower-admin ajouter-mesure titre:[TEST] Steam — 30 minutes consigne:[TEST] …`).
- **Pages / lieux** : `/tower`, Discord `#preuves-tour`.
- **Actions** : 1) ZeyFro dépose une capture conforme au défi mesurable. 2) Constater la mesure automatique (ou le repli sur vote si la mesure est impossible). 3) Cliquer « Signaler un doute » sur une preuve.
- **Attendu** : mesure lue depuis Steam quand le jeu est mesurable ; sinon vote à 1 votant distinct de l’auteur sur 3 jours ; le signalement crée une entrée staff **sans** valider ni refuser la preuve.
- **Preuve à rendre** : capture de la preuve avec son état final + capture du signalement côté staff.
- **Test non lancé ici** : `tower-steam-measure.integration.test.ts` (5 tests, API simulée, Postgres requis).

### C086 et D01 : console OAuth — scope `connections` demandé avec consentement explicite

- **Compte requis** : **ZeyFro** (Melah<3 n'a aucun compte lié : son relevé ne prouve rien pour cette ligne).
- **Pages / lieux** : `/parametres/connexions` (ou l'écran de consentement Discord), `/profil`.
- **Actions** : 1) Se connecter normalement : l'écran Discord ne doit demander que `identify`, `email`, `guilds`. 2) Dans la console, demander l'import des connexions : l'écran de consentement doit s'afficher **à ce moment-là**. 3) Refuser : rien ne doit être importé et aucune erreur ne doit s'afficher. 4) Recommencer et accepter : la liste des comptes liés doit apparaître.
- **Attendu** : le scope `connections` n'apparaît qu'après un clic explicite ; un refus laisse la console intacte sans message d'erreur ; une acceptation affiche les comptes liés.
- **Preuve à rendre** : capture de l'écran de consentement (avant/après) + capture de la console après refus, puis après acceptation.
- **Tests locaux verts** : `discord-connections.test.ts` (dans les 93 tests du 1/12).

### C087 : niveau par jeu et matchmaking

- **Compte requis** : ZeyFro (admin) + deux membres actifs avec des niveaux différents.
- **Pages / lieux** : `/sessions/new` (formulaire d'annonce), `/joueurs`, la page d'une soirée.
- **Actions** : 1) Créer une annonce en renseignant un niveau par jeu. 2) Consulter `/joueurs` avec un compte d'un autre niveau. 3) Vérifier le matchmaking proposé.
- **Attendu** : le niveau saisi est enregistré et relu ; le matchmaking propose des joueurs du même palier (Débutant / Intermédiaire / Confirmé / Compétitif) ; aucun palier inventé.
- **Preuve à rendre** : capture du formulaire rempli + capture de `/joueurs` avec le palier affiché.
- **Test non lancé ici** : `game-levels-matchmaking.integration.test.ts` (4 utilisateurs, Postgres requis).

### C089 et D15 : boosters (rôle sans permission, badge, mur des soutiens, salons)

- **Compte requis** : ZeyFro (booster actif) + Melah<3 (non booster).
- **Pages / lieux** : `/boost`, `/soutiens`, `/profil`, Discord (rôle « Soutien de la Tour », salons boosters).
- **Actions** : 1) ZeyFro ouvre `/boost` et lit son état. 2) Vérifier dans Discord que le rôle « Soutien de la Tour » **n'a aucune permission** et que les salons boosters sont visibles. 3) Melah<3 ouvre `/soutiens` et `/profil` : elle voit le mur des soutiens mais pas les salons ni le badge.
- **Attendu** : badge visible par le booster sur son profil et par les autres sur le mur ; salons réservés aux boosters ; rôle sans permission d'administration ni de modération.
- **Preuve à rendre** : capture Discord des permissions du rôle (aucune cochée en gestion) + captures `/boost`, `/soutiens` et `/profil` des deux comptes.
- **Tests locaux verts** : `booster-support.test.ts` (18), `booster-support-runner.test.ts` (13), `booster-profile.test.ts`.
- **Tests non lancés ici** : `booster-support.integration.test.ts`, `booster-public-xp.integration.test.ts` (Postgres requis).

### Distinction à conserver pour C093

Le correctif de la PR #743 ne prouve que les **libellés** : « Échecs d’envoi Discord (total) », « N groupes … M occurrences cumulées », l'état vide et la limite de liste annoncée. Il ne prouve **pas** une livraison. La preuve C093 reste une **livraison suivie jusqu'au message reçu** : déclencher une écriture Discord, suivre sa ligne `NotificationDelivery` jusqu'à `SENT`, puis constater le message dans le salon. Les deux preuves sont séparées et ne se remplacent pas.

---

## Nettoyage des objets « [TEST] » (soirées, tournois, projets, défis, équipe TEST RECETTE)

**Ce qu'on prouve** : les objets créés pour la recette ne restent ni en base ni dans Discord, et aucun objet réel n'est touché.

**Principe** : un objet n'est candidat que s'il porte le marqueur explicite `[TEST]` dans son nom ou son titre, ou si l'équipe s'appelle exactement « TEST RECETTE ». Aucune ressemblance, aucun « test » seul : une vraie soirée nommée « Soirée test » n'est **jamais** listée. L'inventaire est en **lecture seule** (`scripts/inventory-test-objects.mjs`) : il liste ce qui *serait* supprimé et ne supprime rien.

**Prérequis** : un accès `DATABASE_URL` en lecture (console SQL ou variable locale), et pour les suppressions un compte **créateur** de chaque objet (ou administrateur) sur le site ; un accès Discord de modération pour les salons restants.

### Étape 1 — Simulation (obligatoire d'abord)

1. Lancer, sans rien modifier :
   `DATABASE_URL='<url de lecture>' node scripts/inventory-test-objects.mjs`
   (ajouter `--community <id>` pour restreindre à un serveur, `--json` pour un rapport machine).
2. Relever le total et la liste : identifiant, nom, statut, fil et vocal Discord enregistrés.
3. **Contrôler chaque ligne** : aucun objet sans `[TEST]` ne doit apparaître. Si un objet réel apparaît, **arrêter** et signaler l'écart : ne rien supprimer.
4. Consigner la sortie (date, compte, nombre par catégorie) dans le journal tenu par Maxime, sans secret.

### Étape 2 — Suppression par les chemins normaux de l'application

Supprimer dans cet ordre, un objet à la fois, en repartant de l'identifiant listé (jamais d'après le nom) :

1. **Soirées** : ouvrir `/sessions/<id>` avec son créateur (ou un administrateur) et utiliser le bouton de suppression. La suppression enfile aussi la suppression du fil (`enqueueSessionThreadDelete`) ; le vocal temporaire est nettoyé par la file.
2. **Tournois** : la suppression n'est possible qu'en inscription (`REGISTRATION`) depuis la page du tournoi. Un tournoi `[TEST]` déjà lancé se termine ou s'annule par les actions normales ; ne pas inventer de suppression.
3. **Projets** : ouvrir `/projets/<id>` avec l'organisateur et utiliser la suppression du projet (les fils public et privé sont enfilés pour suppression).
4. **Défis Tower** : il n'existe **pas** de suppression de défi, seulement la désactivation. Utiliser `/tower-admin desactiver id:<id>` (réservé au propriétaire) : le défi ne sort plus du catalogue, les tentatives et preuves déjà attribuées restent lisibles. Ne jamais supprimer une ligne `TowerChallengeDefinition` à la main : des tentatives y sont rattachées.
5. **Équipe « TEST RECETTE »** : la dissoudre depuis `/equipes` (le dernier membre déclenche la dissolution et la suppression de ses salons). Archiver au préalable si le bouton le propose : les salons d'équipe sont renommés « archivé », jamais supprimés par le code ; leur suppression réelle se fait à l'étape 3.

### Étape 3 — Discord (fils et vocaux restants)

1. Attendre un passage de l'exécuteur de notifications (2 minutes) après chaque suppression : les fils et vocaux enregistrés sont supprimés par identifiant.
2. Relancer l'inventaire (étape 1) : les identifiants Discord disparus ne doivent plus apparaître ; un fil ou vocal déjà supprimé laisse `cleanedAt` renseigné.
3. Pour un salon restant listé par l'inventaire, le supprimer **par identifiant** dans Discord (clic droit → Supprimer le salon), jamais par recherche de nom : un homonyme réel pourrait disparaître.
4. Ne jamais supprimer un rôle Discord dans cette procédure.

### Résultat attendu

- L'inventaire ne renvoie plus aucun objet `[TEST]` (soirées, tournois, projets, défis) ni l'équipe « TEST RECETTE » : **0 candidat**.
- Aucun objet réel supprimé : les objets sans marqueur sont toujours présents (contrôle visuel sur `/sessions`, `/tournois`, `/projets`, `/equipes`).
- Les fils et vocaux listés à l'étape 1 ont disparu de Discord ou sont marqués nettoyés.

### Critère OK

Inventaire à 0 candidat **et** absence de perte d'objet réel constatée. KO si un objet sans `[TEST]` a disparu, ou s'il reste un objet `[TEST]` après nettoyage.

### Retour arrière

La suppression d'une soirée, d'un tournoi, d'un projet ou d'une équipe est **définitive** (aucune corbeille). Avant l'étape 2, exporter si nécessaire la fiche concernée ; ne jamais lancer cette procédure sur un objet dont le nom contient `[TEST]` par hasard sans l'avoir confirmé à l'étape 1. La désactivation d'un défi est réversible (`/tower-admin` peut réactiver un défi) : c'est le seul geste réversible de la procédure.
