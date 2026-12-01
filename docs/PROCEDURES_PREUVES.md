# Procédures de preuve : rendre vérifiable ce qui est codé ou fait côté Discord

Chaque section dit comment **prouver** un élément du [cahier final](CAHIER_FINAL.md) : prérequis, actions numérotées, résultat attendu, ce qu'il faut capturer, critère OK ou KO, retour arrière. Rédigé pour que ChatGPT ou Maxime puissent l'exécuter sans connaître le code. Les 17 éléments : C002, C003, C005, C010, C011, C045, C053, C056, C059, C093, C094, D01, D14, D15, D16, D18, D19.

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
  4. Attendre le résultat (quorum de 3 votants ou fin de délai) : message mis à jour, boutons retirés, étage crédité, MP de l'auteur envoyé par la file.
  5. `SELECT "status", count(*) FROM "NotificationDelivery" WHERE "channel" = 'DISCORD_DM' GROUP BY 1;` : aucun `FAILED` inexpliqué.
- **Résultat attendu** : parcours complet sans erreur ; un seul message par preuve ; étage crédité une seule fois.
- **Critère OK** : captures 1 à 4 conformes et SQL sans échec ; KO sinon.
- **Retour arrière** : retirer `TOWER_DISCORD_VOTES_ENABLED` (retour au vote sur le site) ; l'étage de test reste (sans conséquence).

**Essai ciblé en production — 25/11/2026, Melah<3 (Régulars)** : `/aide`, `/profil`, `/boost`, `/tower defi`, `/tower progression` et `/tower classement` ont répondu en privé et en français. Le bouton « Déposer ma preuve » a ouvert le formulaire (lien, code/description, consentement). Le formulaire a été fermé sans envoi ; aucun vote ni preuve n'a été soumis. Cela confirme seulement ces contrôles ciblés, pas le critère C059 : aucun défi n'a été réalisé, et les étapes de preuve publique, vote avec un second membre, résultat et requête SQL restent non vérifiées. Les captures de l'essai ne sont pas conservées dans le dépôt.

**Règle de l'échéance d'un vote de preuve (relevé 30/11/2026, code : `src/lib/tower-challenge-voting.ts`, `src/lib/tower-challenges.ts`)** :
- L'échéance se compte depuis le **dépôt de la preuve** (`submittedAt`, instant réel), pas depuis `/tower defi` ni l'attribution : `submittedAt` + 24 h.
- À l'échéance, moins de 3 votants distincts (hors auteur et coéquipiers) = **une seule prolongation** : `voteExtendedAt` est posé, l'échéance devient `submittedAt` + 48 h et le message public est réédité avec la nouvelle heure. Encore moins de 3 = rejet sans pénalité (une resoumission, 48 h).
- Avec au moins 3 votants : majorité stricte des ✅ = validé ; égalité ou majorité de ❌ = refusé. L'heure affichée est un horodatage Discord (`<t:epoch:f>`), donc l'heure locale du lecteur ; aucun décalage de fuseau côté code (`now()` = `Date.now()` réel, aucune conversion « horloge murale » dans ce chemin).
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

### État des preuves au 1ᵉʳ décembre 2026 (à lire avant de tester)

- **C109** exige un **compte Discord neuf** : le compte de test habituel a déjà le rôle Régulars, il ne prouve plus rien. Le compte neuf est retiré du serveur après la preuve (retour arrière).
- **C118** (panneau YAGPDB) reste **partiel** tant que la validation d'accès et les permissions du rôle ne sont pas prouvées : Melah a ajouté puis retiré la réaction 📊, et le salon `Sondages` est apparu puis a disparu. Ces allers-retours ne sont pas une preuve : il faut un panneau publié, une réaction posée, un membre validé, et les permissions du rôle capturées.
- **C115** : les anciens résultats de recherche « Atlas » **ne suffisent pas** (« aucun événement récent » n'est pas une preuve d'arrêt, cf. [TOWER_ATLAS_ARRET.md](TOWER_ATLAS_ARRET.md)). Il faut l'écran Intégrations **et** le journal d'audit sur 7 jours.
- **S10** (à traiter par Codex CLI, rappelé ici pour ne pas le confondre avec C109) : compte **dédié à supprimer** et **contrôle SQL avant/après en lecture seule**.
- Aucune de ces procédures n'écrit dans Vercel, Neon ou Discord : lectures, captures, et pour A02 une suppression manuelle de messages par ZeyFro.

## Prompts copiables (sessions Claude sans accès aux fichiers du dépôt)

Chaque bloc est autonome : il rappelle le compte requis, les étapes, le résultat attendu, les critères et la preuve à rendre. Remplacer les valeurs entre `< >`.

### C109 — compte neuf jusqu'à Régulars

```
Tu fais la recette C109 de GameNight (serveur The Tower). Je te donne les captures ; tu ne modifies rien côté serveur.
Compte requis : un compte Discord NEUF (jamais membre, pas administrateur). Le compte de test habituel a déjà Régulars : inutilisable ici.
Étapes :
1. Navigation privée, invitation officielle du site, arrivée sur #bienvenue (capture).
2. Lire #règlement en entier puis valider par le bouton/réaction YAGPDB affiché (capture avant/après validation).
3. ZeyFro : Paramètres du serveur → Membres → compte neuf → capture du rôle Régulars + heure de validation.
4. Parcourir la colonne des salons : zones 1 à 4 et 6 visibles, #rankers et salons staff invisibles (capture).
5. Tenter d'écrire dans #règlement : refus attendu (capture).
6. /aide dans #commandes-bot : réponse privée « Visible uniquement par toi » (capture).
Attendu : Régulars automatique, zones 1-4 et 6 visibles, aucun salon staff, écriture refusée dans #règlement, /aide privé.
✅ six constats capturés et datés — 🟡 rôle obtenu mais un contrôle manquant (ex. refus d'écriture non testé) — ❌ pas de rôle, salon staff visible, ou écriture possible dans #règlement.
Preuve à rendre : captures datées (validation, rôle, liste des salons, refus, /aide) + la ligne ETAT C109 remplie.
Retour arrière : ZeyFro retire Régulars puis retire le compte du serveur.
```

### C115 — arrêt de l'attribution Atlas

```
Tu fais la recette C115 de GameNight : les étages ne doivent venir que de GameNight, Atlas n'en attribue plus.
Compte requis : ZeyFro (Intégrations, Rôles, Journal d'audit) + le compte de test membre. Lecture seule, on ne retire aucun rôle.
Étapes :
1. Paramètres du serveur → Intégrations → Atlas : état de l'attribution (active / en pause / absente), capture sans jeton ni URL secrète.
2. Rôles : compter les rôles « Étage N » restants (ils peuvent rester, c'est l'attribution qui doit être arrêtée), capture.
3. Journal d'audit → « Membre mis à jour » sur 7 jours : chaque ajout de rôle Étage et son auteur, capture.
4. Compte de test : /tower progression puis /profil, les étages affichés sont ceux validés dans GameNight (capture).
5. Faire gagner un étage par la voie normale (preuve déposée, vote validé), recompter les rôles et relire le journal : aucun rôle ajouté (captures avant/après).
Attendu : aucune attribution Atlas sur la période, étages GameNight affichés, aucun rôle Étage ajouté après le gain.
✅ état Atlas + journal sur 7 jours sans attribution Atlas + gain sans rôle — 🟡 tout est conforme mais l'état Atlas n'est pas lisible — ❌ attribution Atlas dans le journal ou Atlas encore actif.
Attention : les anciens résultats de recherche « Atlas » ne suffisent pas.
Preuve à rendre : captures (Intégrations, rôles, journal, progression, avant/après du gain) + ligne ETAT C115.
```

### C123 — anti-raid, anti-spam, bots et applications

```
Tu fais la recette C123 de GameNight : protections actives et intégrations connues, sans droit excessif.
Compte requis : ZeyFro (Sécurité, AutoMod, Intégrations, Journal d'audit) + compte de test membre (peut être exclu temporairement).
Étapes :
1. Paramètres du serveur → Sécurité : niveau de vérification, filtrage des médias explicites, 2FA modération (capture).
2. Paramètres du serveur → AutoMod : chaque règle active (spam, mots interdits, mentions massives), déclencheur, action (capture complète).
3. Intégrations : liste des bots/applications, signaler tout bot inconnu ou administrateur, recouper avec PERMISSIONS_BOTS.md (capture).
4. Journal d'audit « Bot ajouté » et « Commande d'application » sur 30 jours (capture).
5. Compte de test : 5 messages identiques en moins de 10 s dans un salon de test ; noter la réaction (suppression, alerte, exclusion) et capturer. Attendre la fin d'une éventuelle exclusion.
Attendu : vérification et filtrage réglés, au moins une règle AutoMod active, aucun bot inconnu administrateur, réaction observée au spam.
✅ cinq constats capturés — 🟡 réglages présents mais spam de test non déclenché (noter la règle et son seuil) — ❌ bot inconnu administrateur, aucune protection, ou spam sans réaction.
Preuve à rendre : captures Sécurité, AutoMod, Intégrations, journal, essai anti-spam + ligne ETAT C123.
```

### C125 — exigences générales (testable, documenté, mobile, isolé)

```
Tu vérifies C125 de GameNight : une exigence est testable, documentée, mobile et sans effet sur une autre communauté.
Compte requis : un membre de la communauté A ; ZeyFro pour l'identifiant de la communauté B. Lecture seule.
Étapes :
1. npm run etat:compteur puis npx vitest run src/lib/etat-compteur.test.ts : compteurs recalculés, test vert (capture de la sortie).
2. Retrouver dans docs/PROCEDURES_PREUVES.md la procédure de l'élément contrôlé (ex. C109) : preuve documentée, pas seulement codée.
3. À 390 px de large, ouvrir /, /classement et /profil/personnalisation : aucun défilement horizontal, cibles ≥ 44 px (3 captures).
4. Avec le compte A, appeler /classement?communaute=<id B> : refus (404/redirection), aucune donnée de B (capture).
5. npx vitest run src/lib/community-scope.test.ts src/components/touch-targets.test.ts : vert (capture).
Attendu : compteurs recalculés, procédure trouvée, trois pages mobiles conformes, isolation refusée, tests verts.
✅ cinq étapes observées — 🟡 un contrôle manque (souvent l'isolation réelle faute d'une seconde communauté) — ❌ débordement à 390 px, donnée d'une autre communauté visible, ou test d'isolation rouge.
Preuve à rendre : captures (compteur, 390 px ×3, refus inter-communautés, tests) + ligne ETAT C125.
```

### C127 — développement communautaire

```
Tu vérifies C127 de GameNight sur 4 semaines : soirées hebdomadaires, créateurs, partenariats, réseaux.
Compte requis : ZeyFro (annonces, comptes officiels) + un membre non staff ayant organisé une soirée. Lecture seule.
Étapes :
1. /sessions : soirées terminées sur 4 semaines (date, jeu, organisateur), capture du tableau.
2. Discord /soiree liste : mêmes soirées, au moins une par semaine annoncée dans #annonces-gamenight (capture).
3. Organisateurs distincts sur la période : au moins deux, dont un non staff (captures des profils, pseudos masqués si besoin).
4. Partenariats : relever dans docs/ la liste annoncée et vérifier une trace publique pour chacun ; si aucun partenariat, l'écrire explicitement (écart, pas preuve).
5. Réseaux sociaux : comptes officiels et date de dernière publication (capture).
Attendu : ≥ 1 soirée/semaine sur 4 semaines, ≥ 2 organisateurs dont un non staff, partenariats tracés ou absence documentée, réseaux actifs.
✅ cinq constats sur toute la période — 🟡 activité réelle mais un volet manquant (partenariats ou réseaux) — ❌ moins d'une soirée/semaine, un seul organisateur, ou aucune trace publique.
Preuve à rendre : captures (sessions, annonces, organisateurs, partenariats, réseaux) + ligne ETAT C127 avec l'écart éventuel.
```

### A02 — #bienvenue sans messages de départ Koya (action de ZeyFro)

```
Tu encadres A02 de GameNight : #bienvenue ne doit plus montrer les messages de départ « Koya » et doit rester en lecture seule.
Compte requis : ZeyFro (gestion des messages : c'est lui qui agit) + compte de test non staff. Aucune requête API du dépôt.
Étapes :
1. #bienvenue, défilement de l'historique : repérer les messages de départ dont l'auteur est Koya (capture AVANT, pseudos masqués).
2. Pour chacun : clic droit → Supprimer le message, confirmer. Ne supprimer ni le message d'accueil ni un message de membre.
3. Paramètres du salon → Permissions : @everyone et Régulars « Voir le salon » autorisé, « Envoyer des messages » refusé ; staff et bots conservent l'écriture (capture).
4. Compte de test : #bienvenue lisible, envoi refusé (capture du refus).
Attendu : plus aucun message de départ Koya, message d'accueil présent, salon lisible mais non inscriptible pour les membres.
✅ avant/après + permissions + refus capturés — 🟡 messages retirés mais permissions non capturées — ❌ message Koya restant, ou membre pouvant écrire.
Preuve à rendre : captures avant/après, permissions, refus d'écriture + ligne ETAT A02.
```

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
