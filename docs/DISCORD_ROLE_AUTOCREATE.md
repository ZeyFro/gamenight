# /role : création automatique de rôle de jeu

Flag : `DISCORD_ROLE_AUTOCREATE_ENABLED` (OFF par défaut). Migration `20261118130500_discord_role_requests` (table `DiscordRoleRequest`, additive).

## Fonctionnement

1. `/role creer jeu:X` (ou `/role attribuer jeu:X` quand X n'existe pas) : recherche par nom normalisé (sans accent, sans ponctuation, sans préfixe « jeu », insensible à la casse et, en recherche, à l'ordre des mots). Un rôle existant est attribué directement (comportement #460).
2. Rôle absent, flag ON : **aucune écriture Discord** dans la commande. Une `DiscordRoleRequest` (PENDING) et un `NotificationEvent` ADMIN `ROLE_AUTOCREATE` + une `NotificationDelivery` BOT sont écrits. L'executor (`create_game_role`) crée le rôle **sans aucune permission** (non mentionnable, non affiché à part) puis l'attribue au demandeur et synchronise son centre d'intérêt.
3. Idempotence : le nom normalisé est unique par serveur ; un rejeu retrouve le rôle (jamais de doublon) ; le `roleId` est persisté avant l'attribution.

## Règles

- 1 création par joueur et par semaine (fenêtre glissante de 7 jours, verrou `CronLock` par joueur). Les demandes en échec ou abandonnées (PENDING depuis plus de 2 h) ne comptent pas.
- Plafond configurable `DISCORD_ROLE_MAX_GUILD_ROLES` (défaut 200, jamais plus que la limite Discord de 250) : refus au-delà.
- Alerte staff dès 80 % de 250 rôles (200) : événement ADMIN `ROLE_CAPACITY_ALERT` (un par jour et par serveur), journal `error`, visible dans le tableau de bord /admin (sujet O). Aucun message Discord n'est envoyé automatiquement.
- Un rôle sensible (nom réservé, permission élevée, géré par une intégration) n'est jamais attribué.
- Exige `DISCORD_ROLE_COMMAND_ENABLED`, `NOTIFICATION_EXECUTOR_ENABLED`, le jeton du bot.

## Activation (à indiquer à Maxime)

Avant d'activer : **supprimer d'abord les 134 rôles « Étage »** (suppression manuelle par le propriétaire, jamais par le code) pour repartir sous le plafond de 200 rôles.

## Choisir ses rôles de jeu depuis GameNight (`/profil/roles`)

Page « Mes rôles de jeu » (onglet du profil), à la place des réactions YAGPDB. Même interrupteur que `/role` : `DISCORD_ROLE_COMMAND_ENABLED` exactement `true` ; éteint ou bot indisponible, la page reste lisible et n'agit pas.

- **Source** : `src/lib/discord-game-roles.ts`, qui réutilise `discord-guild-roles.ts` (rôle sensible) et `discord-rest.ts` (lecture des rôles, ajout/retrait). L'état coché est lu SUR Discord.
- **Liste blanche stricte**, recalculée à chaque lecture et à chaque enregistrement (jamais lue du client) : rôle sans AUCUNE permission, non géré, hors staff / prestige / booster / bot / séparateur / `@everyone`, et sous le rôle du bot. Liste choisie en administration (`/admin/roles-de-jeu`, colonne `Community.gameRoleIds`, rôles existants seulement, aucune création) ; liste vide = repli sur les rôles sous le séparateur « ━━ JEUX ━━ » jusqu'au séparateur suivant.
- **Enregistrement** : action serveur (identité = session), membre ACTIF d'une communauté ACTIVE, `checkSharedRateLimit` (10 par minute), seuls les rôles dont l'état diffère de Discord sont ajoutés/retirés (idempotent), un message par rôle, une erreur sur un rôle ne bloque pas les autres. Les autres rôles du membre ne sont jamais touchés. Le centre d'intérêt du profil n'est pas modifié (contrairement à `/role`).
- **Administration** : `saveGameRoleListAction` (`requireAdmin`, `recordSensitiveOperation` action `admin.game_roles`) refuse TOUT l'enregistrement si un rôle est inexistant, géré, porteur d'une permission ou réservé.
- Migration additive `20261204150000_community_game_role_ids` (retour arrière manuel : `prisma/rollbacks/`).
