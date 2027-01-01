# Plan d'allumage des interrupteurs — par lots, pour ChatGPT

> Relevé du 23 novembre 2026, complété le 27 novembre 2026. Objectif : **un seul lancement, cahier entièrement terminé** (voir [CAHIER_FINAL.md](CAHIER_FINAL.md)). Les allumages se font **par ChatGPT dans Vercel**, guidé par ce document. Claude Code n'écrit jamais dans Vercel.

> **Relevé Production du 25/11/2026, 19 h 45 (Paris)** : R5 a commencé à être configuré, mais n'est pas validé. Vercel liste en Production `RETENTION_CLEANUP_ENABLED`, `RETENTION_CLEANUP_MODE`, `VOICE_PRESENCE_ENABLED`, `HOSTING_ALERT_ENABLED`, `DISCORD_THREAD_CLEANUP_ENABLED` et `DISCORD_THREAD_CLEANUP_MODE` ; leurs valeurs Sensitive sont cachées. Sur le déploiement `dpl_8aqUmjR9VU3G9qv51dnN3iaPUC4N` (READY, commit `ccbba827`), le cron `discord-thread-cleanup` s'est exécuté à 19 h 15, 19 h 30 et 19 h 45 en `dryRun: true`, avec zéro fil archivé ou supprimé. Les journaux montrent aussi des passages sans erreur pour Steam (7 comptes traités), boosters (15 membres contrôlés), rappels (une soirée vérifiée), notifications (aucun envoi en attente) et vérification Steam des défis (zéro défi à vérifier). Ces six passages prouvent que les tâches s'exécutent ; ils ne valident ni les parcours de joueurs, ni l'effacement après une semaine, ni les push, le vocal ou l'alerte d'hébergement. Aucune nouvelle écriture ou activation ne découle de ce constat. La branche Neon `avant-R5-20261125` existe (créée le 25/11 à 00 h 55, heure de Paris) ; le projet compte 10 branches sur 10. Vérifier les valeurs effectives et préserver cette sauvegarde avant tout autre geste.

> **Relevé Production du 27/11/2026** : 20 interrupteurs sont `true` en Production, ajoutés les 23 ou 24/11 : `ADMIN_DASHBOARD_V2_ENABLED`, `DISCORD_CONNECTIONS_SCOPE_ENABLED`, `DISCORD_ROLE_AUTOCREATE_ENABLED`, `DISCORD_ROLE_COMMAND_ENABLED`, `DISCORD_TEAM_SPACES_ENABLED`, `GAME_LEVELS_ENABLED`, `GAME_LEVELS_MATCHMAKING_ENABLED`, `GAME_PLATFORMS_ENABLED`, `NOTIFICATION_CENTER_ENABLED`, `PLAYER_MATCHING_ENABLED`, `POTES_FRIENDS_ENABLED`, `PROFILE_CUSTOMIZATION_ENABLED`, `PROFILE_VISIBILITY_ENABLED`, `TOWER_CHALLENGE_PROPOSALS_ENABLED`, `TOWER_CHALLENGE_REPLACEMENT_ENABLED`, `TOWER_IRREGULAR_GRANTS_ENABLED`, `TOWER_SEASON_AWARDS_ENABLED`, `TOWER_STEAM_AUTOVALIDATE_ENABLED`, `TOWER_TEAM_DAILY_ENABLED`, `WHO_PLAYS_TONIGHT_ENABLED`. `DISCORD_BOOSTERS_ENABLED` et `SESSION_VISIBILITY_ENABLED` sont également `true` (mis à jour le 24/11). **Aucun n'est vérifié en réel** : les lots ci-dessous gardent leurs contrôles, mais les variables correspondantes n'ont plus à être posées. Aucun autre flag ne s'allume sans accord explicite de Maxime.

## Ordre de lancement (26/12/2026) — à suivre par Maxime

**Cette section est la marche à suivre.** La suite du fichier donne le détail de chaque variable. Un groupe à la fois : poser les variables, redémarrer, faire l'essai d'une minute, passer au suivant seulement s'il réussit.

- **Allumer** : la valeur est exactement `true`. Sur Vercel : Settings → Environment Variables (Production), puis Redeploy. Sur le serveur maison : ajouter la ligne dans `/opt/gn/app.env`, puis `sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d app`.
- **Revenir en arrière** : enlever les variables du groupe (ou mettre `false`) et redémarrer de la même façon. Aucune donnée n'est effacée. Les exceptions sont dites dans le groupe.
- **Déjà allumées** : le dernier relevé date du 27/11 (en tête de fichier). La valeur actuelle de `V6_ENABLED`, `NEW_DESIGN_ENABLED` et des autres variables récentes n'a pas été relevée : regarder avant d'ajouter.

### Groupe 0 — avant d'allumer quoi que ce soit (rien à voir à l'écran)

1. Les PR sont fusionnées dans l'ordre de la répétition ([#1069](https://github.com/ZeyFro/gamenight/pull/1069)). Une variable dont la PR n'est pas fusionnée ne fait rien.
2. Le dernier run « Migrations Production » est vert (sur le serveur maison : l'application démarre avec `GAMENIGHT_MIGRATION_GATE=strict`). Nouvelles migrations : `card_trades`, `faction_war`, `mini_games`, `profile_status`.
3. Les tâches planifiées tournent, au moins `/api/cron/notification-executor` et `/api/health` ([Pour ChatGPT (b)](#pour-chatgpt)). Les tâches nouvelles sont dans le tableau ci-dessous.
4. Les visuels de chaque groupe sont validés. Ce qui n'est pas validé reste éteint.

5. Une seule fois, juste après la fusion de #1043, rattraper les badges de tournoi : `POST /api/backfill/tournament-badges` avec l'en-tête `Authorization: Bearer <CRON_SECRET>` (essai, rien n'est écrit : lire `missing`), puis la même adresse avec `?execute=true`. Ce n'est pas une tâche planifiée.

Essai : ouvrir le site, se connecter, ouvrir l'accueil et `/sessions` sans erreur.

### Tâches planifiées nouvelles (s'ajoutent à [Pour ChatGPT (b)](#pour-chatgpt))

| Tâche (GET, `Authorization: Bearer <CRON_SECRET>`) | Cadence (Europe/Paris) | À créer avec | Sans elle |
| --- | --- | --- | --- |
| `/api/cron/faction-war` | 1 fois par jour à 01:35 | groupe 7, `FACTION_WAR_ENABLED` | **aucune guerre ne s'ouvre ni ne se termine** |
| `/api/cron/rank-roles-sync` | 1 fois par jour à 05:50 | groupe 10, après le mode `execute` | les rôles Discord ne suivent plus les changements |

Aucune autre PR n'ajoute de tâche. Sur le serveur maison, les minuteurs les contiennent déjà ([TACHES_SERVEUR.md](TACHES_SERVEUR.md)) : fusionner #1047 et #1041 avant de les installer.

### Groupe 1 — habillage

`NEW_DESIGN_ENABLED`, `V6_ENABLED` (les deux ensemble), puis les 7 variables du [lot A1](#lot-a1--premier-lot-7-variables-affichage-seulement) qui ne sont pas encore posées. Presque tout ce qui suit a besoin de la V6.

- Essai : l'accueil a le nouveau cadre ; sur téléphone, la barre du bas et « Plus » s'ouvrent ; « Apparence » change clair/sombre.
- Retour : enlever `V6_ENABLED` seul rend les anciens écrans, mais éteint aussi les fonctions qui l'exigent (pass, idées, factions, bilan, trophées, échanges).

### Groupe 2 — cartes et boosters

**Avant** : des cartes importées **puis activées** ([AJOUTER_DES_CARTES.md](AJOUTER_DES_CARTES.md) si présent, sinon [IMPORT_CARTES.md](IMPORT_CARTES.md) : essai, importer, activer). Sans carte active, aucun booster ne s'ouvre.

1. `TCG_ENABLED`. Essai : `/cartes`, ouvrir un booster, les cartes apparaissent dans l'album.
2. `TCG_USAGES_ENABLED` (albums récompensés, atelier : boost, avatar, vitrine). Essai : « L'atelier » montre ces outils.

Retour : les cartes et boosters déjà obtenus restent en base.

### Groupe 3 — missions et boutique

`MISSIONS_ENABLED` (les coffres demandent aussi le groupe 2), `SHOP_ROTATION_ENABLED`, `GRADE_SHELVES_ENABLED`.

- Essai : `/missions` propose des missions ; la boutique (`/profil/boutique`) a la sélection de la semaine ; un rayon au-dessus de son grade a un cadenas et aucun bouton « Acheter ».

### Groupe 4 — progression

`SEASON_PASS_ENABLED`, `TOWER_COSMETICS_ENABLED` (exige `PROFILE_CUSTOMIZATION_ENABLED` et `TOWER_CHALLENGES_ENABLED`, déjà allumés au 27/11), `STEAM_PLAY_XP_ENABLED` (chaque membre doit aussi l'accepter dans son profil).

- Essai : `/pass` affiche les paliers ; `/profil/personnalisation` montre les nouvelles pièces de la Tour ; `/profil/parametres` propose l'XP Steam.
- Retour : points, récompenses et objets déjà gagnés restent acquis.

### Groupe 5 — profils et potes

`PROFILE_HIGHLIGHTS_ENABLED` (migration `profile_status`), `FRIEND_CARD_ENABLED` (exige `POTES_FRIENDS_ENABLED`), et si voulu `POTE_AFFINITY_ENABLED`, `POTE_FAVORITES_ENABLED`, `BANNER_ANIMATION_LEVEL_ENABLED`.

- Essai : `/profil` montre « Salle des trophées » et « Statut du moment » (enregistrer un statut) ; la fiche d'un ami montre la carte d'amitié.

### Groupe 6 — échanges et compléments des cartes

Après le groupe 2. `CARD_TRADES_ENABLED` (exige `POTES_FRIENDS_ENABLED`, migration `card_trades`), `CARD_EXTRAS_ENABLED`, `CARD_PITY_ENABLED` (affichage seulement : les chances de tirage ne changent pas).

- Essai : `/cartes/echanges` s'ouvre ; `/cartes/calendrier` liste les jeux à venir ; un compteur est visible sous les boosters.
- Retour : les offres restent en base. **Attendre la migration verte** avant d'allumer.

### Groupe 7 — jeux en plus

Un par un :

| Variable | Avant | Essai d'une minute |
| --- | --- | --- |
| `IDEA_BOX_ENABLED` | V6 | `/idees` : proposer une idée, la soutenir avec un autre compte |
| `MINI_GAMES_ENABLED` | migration `mini_games` ; le duel demande le groupe 2 | `/mini-jeux` : répondre au quiz, voir son score |
| `FACTION_WAR_ENABLED` | V6, migration `faction_war`, équipes activées sur le serveur ; **créer la tâche** `/api/cron/faction-war` (1 fois par jour après 1 h) | appeler la tâche une fois, puis `/factions` montre la guerre du mois |
| `ASSISTANT_ENABLED` | pour Discord : réenregistrer les commandes ([ASSISTANT.md](ASSISTANT.md)) | `/assistant` : écrire « soirée vendredi 21h », un résumé s'affiche (ne pas confirmer) |
| `YEAR_RECAP_ENABLED` | V6 | `/bilan` affiche l'année |

Retour : supprimer la variable. La commande `/assistant` déjà enregistrée reste visible dans Discord et répond « pas encore ouverte ».

### Groupe 8 — spectacle (après validation des visuels)

`BOOSTER_SPECTACLE_ENABLED`, `APP_THEMES_ENABLED`.

- Essai : la case « Animation » apparaît à côté de « Sons » ; `/apparence` a la carte « Thèmes et célébrations ».

### Groupe 9 — anciens lots pas encore allumés

[A2](#lot-a2--administration-des-communautés-écrit-en-base-via-linterface), [D](#lot-d--soirées), [E](#lot-e--équipes-et-tournois), [F](#lot-f--mémoire-du-serveur-jeux-gratuits-projets), [G et G2](#lot-g--écritures-discord-rôles-salons-signalement), [H](#lot-h--données-et-médias-chacun-demande-une-décision-voir-questions_maximemd), [I](#lot-i--surveillance-de-lhébergement-alerte-avant-saturation) et [J](#lot-j--compléments-variables-restantes-à-poser-avec-le-lot-indiqué) : variables, vérifications et retour arrière y sont écrits. `TOURNAMENT_PRIVATE_ENABLED` va avec le lot E.

### Groupe 10 — écritures Discord nouvelles (une par une)

Commandes : après la variable, réenregistrer les commandes ([DISCORD_COMMANDES.md](DISCORD_COMMANDES.md)).

| Variable | Avant | Essai d'une minute | Retour |
| --- | --- | --- | --- |
| `DISCORD_CARTES_COMMAND_ENABLED` | groupe 2 | `/cartes` répond en privé | supprimer la variable |
| `DISCORD_FAMILLE_COMMAND_ENABLED`, `DISCORD_NOTIFS_COMMAND_ENABLED` | — | `/famille` et `/notifs` répondent en privé | supprimer la variable |
| `TCG_RARE_PULL_ANNOUNCE_ENABLED` | groupe 2, salon des soirées réglé | rien à forcer : la prochaine carte Mythique ou Sommet est annoncée, sans ping | supprimer la variable |
| `DISCORD_RANK_ROLES_ENABLED` (mode vide = essai) | 14 rôles créés, voir ci-dessous et [ROLES_DISCORD_E04.md](ROLES_DISCORD_E04.md) | `/admin/roles-discord` → « Aperçu des changements » : rien n'est écrit | **mode `rollback` et retrait des rôles AVANT d'éteindre** |

Rôles, seulement après un aperçu sans rouge : `DISCORD_RANK_ROLES_MAP` rempli, puis `DISCORD_RANK_ROLES_MODE=execute`, « Appliquer ce lot » (25 membres), vérifier sur Discord. Ensuite, créer la tâche `/api/cron/rank-roles-sync` (1 fois par jour).

### Groupe 11 — annonce aux membres (en dernier)

1. `WHATS_NEW_LAUNCH_DATE` : le jour du vrai lancement, `AAAA-MM-JJ` (#1102, voir [NOUVEAUTES.md](NOUVEAUTES.md)). Sans elle, la mise à jour du lancement n’est publiée nulle part.
2. `WHATS_NEW_WINDOW_ENABLED`. Essai : la fenêtre « Les nouveautés » s'ouvre une fois ; chaque carte mène à une page qui s'ouvre.
3. `APP_UPDATE_ANNOUNCE_ENABLED` (exige `NOTIFICATION_EXECUTOR_ENABLED`, `DISCORD_BOT_SESSION_ANNOUNCE_ENABLED`, le jeton du bot et le salon des soirées). `/admin/nouveautes` : relire l'aperçu, puis « Annoncer ». **Un message envoyé ne se corrige pas** depuis le site.

### À ne pas allumer au lancement

| Variable | Pourquoi |
| --- | --- |
| `VOICE_PARTY_ENABLED` | demande le vocal (`VOICE_PRESENCE_ENABLED`) et son worker sur le serveur maison |
| `TOWER_VOTE_EARLY_CLOSE_ENABLED` | règle proposée, pas encore validée |
| `GAME_RANK_IMPORT_ENABLED` | voir la section C102 |
| `READ_ONLY_MODE` | pause d'urgence : plus aucune écriture |
| `TACHES_SERVEUR_ENABLED` | serveur maison seulement, le jour de la bascule ([TACHES_SERVEUR.md](TACHES_SERVEUR.md)) : jamais en même temps que cron-job.org |

### Rôles Discord à valider (E04) — répondre oui ou non

« King of the Tower » est le rôle personnel de Maxime : il n'est pas dans la liste et GameNight n'y touche pas. Aucun rôle n'a de permission ni de mention. De haut en bas, sous le rôle du bot :

| N° | Rôles, dans l'ordre | Couleur | Affiché à part |
| --- | --- | --- | --- |
| R1 | Tour · Souverain, Grande Famille, Gardien, Examinateur, Irrégulier, High Ranker, Ranker, Régulier (8 rôles, chacun préfixé « Tour · ») | aucune | oui |
| R2 | Grade · Légende | `#ac69fa` | non |
| R3 | Grade · Diamant | `#598dcc` | non |
| R4 | Grade · Platine | `#3c9995` | non |
| R5 | Grade · Or | `#b08323` | non |
| R6 | Grade · Argent | `#828b9d` | non |
| R7 | Grade · Bronze | `#b5703c` | non |
| R8 | Le nom « Tour · Souverain » (autres idées : Zénith, Monarque, Couronne) | — | — |

Les six couleurs gardent au moins 3:1 sur les fonds clair et sombre de Discord (calculé, pas regardé sur un vrai serveur).

---
## Interrupteurs des PR de jeu, à verser dans l'inventaire (26/12/2026)

Éteints par défaut. Ils rejoindront l'inventaire quand leur ligne sera dans `.env.example` (la garde l'exige). Lignes à y ajouter :

```
# SEASON_THEME_ENABLED="false"
# ASSISTANT_ENABLED="false"
# CARD_EXCLUSIVE_UNLOCK_ENABLED="false"
# CARD_RARITY_FX_ENABLED="false"
```

| Variable | Rôle | Dépend de | PR |
| --- | --- | --- | --- |
| `SEASON_THEME_ENABLED` | thème de saison du pass (S01) : titres, bannière et pièces ajoutées à la main aux paliers des saisons à venir | `SEASON_PASS_ENABLED`, personnalisation du profil | #1143 |
| `ASSISTANT_ENABLED` | assistant GameNight (R10) : page `/assistant` et commande Discord `/assistant` (à enregistrer après allumage), sans IA ni appel externe | — | #1046 |
| `CARD_EXCLUSIVE_UNLOCK_ENABLED` | cartes exclusives gagnées (T04), données par le cron notification-executor | `TCG_ENABLED` | #1105 |
| `CARD_RARITY_FX_ENABLED` | un effet visuel par rareté de carte (T02), CSS seulement | `TCG_ENABLED` | #1128 |

## Jeu affiché sur Discord et parties vocales (R12 / R03 hors soirée)

Éteints par défaut, à la valeur exacte `true`. Étude et règles : `docs/R12_JEU_DISCORD.md`. **Jamais essayé sur le vrai Discord.** Ils rejoindront l'inventaire quand leurs lignes seront dans `.env.example`. Lignes à y ajouter :

```
# DISCORD_PLAY_ENABLED="false"
# DISCORD_PRESENCE_ENABLED="false"
# DISCORD_VOICE_PARTY_ENABLED="false"
```

| Variable | Rôle | Dépend de |
| --- | --- | --- |
| `DISCORD_PLAY_ENABLED` | application : accord dans le profil, `/admin/jeux-discord`, affinité ; à poser aussi côté bot | migration `20261228100000_discord_play` |
| `DISCORD_PRESENCE_ENABLED` | bot : connexion permanente avec l'intent privilégié « Presence » ; XP au barème et au plafond Steam | `DISCORD_PLAY_ENABLED`, portail Discord |
| `DISCORD_VOICE_PARTY_ENABLED` | bot : états vocaux et parties sans soirée ; mission « avec des potes » (si `MISSIONS_ENABLED`) | les deux ci-dessus |

Étapes d'allumage (serveur maison seulement, jamais Vercel) :

1. Décision de Maxime : rouvrir C101 et Q8 (🚫 dans `ETAT.md`), et relire la politique développeur Discord.
2. Migration appliquée, application à jour sur le serveur.
3. **D'abord** le portail développeur Discord : page *Bot*, activer *Presence Intent*. Sans cela la connexion est refusée (code 4014) : le bot l'écrit dans ses journaux et arrête cette seule connexion (le vocal des soirées continue).
4. Poser `DISCORD_PLAY_ENABLED=true` puis `DISCORD_PRESENCE_ENABLED=true` dans le fichier d'environnement du conteneur de l'application (et dans Vercel, `DISCORD_PLAY_ENABLED` seul, si les membres passent par Vercel : même base obligatoire), redémarrer. Le conteneur a besoin de `DISCORD_BOT_TOKEN`, de `VOICE_PRESENCE_WORKER_MODE=standalone` (déjà dans l'image) et ne doit être ni en pause ni isolé.
5. Essai : 2 comptes consentants et 1 témoin sans accord (rien ne doit être écrit pour lui).
6. Ensuite seulement `DISCORD_VOICE_PARTY_ENABLED=true` et redémarrer.

Retour arrière : retirer les variables et redémarrer. Rien n'est plus demandé à Discord ; les membres peuvent toujours retirer leur accord. Purge : 30 jours (temps de jeu), 1 an (soirées vocales), par le bot chaque jour et par `monthly-tasks`. Migration : `prisma/rollbacks/20261228100000_discord_play.sql`.

## Inventaire des interrupteurs — référence exhaustive

> Déplacé depuis `CLAUDE.md` le 01/12/2026 (44 Ko de puces y rendaient la lecture initiale impossible).
> **Rien n'a été résumé** : le tableau donne la vue d'ensemble (variable, rôle, valeur relevée en
> Production, lot d'allumage) et le détail intégral de chaque puce suit, tel quel. Les règles
> d'allumage (un lot à la fois, Production seulement, redéploiement unique, retour arrière) sont
> celles de ce document, plus haut.

| Variable | Rôle | Valeur Production | Lot |
| --- | --- | --- | --- |
| `TOWER_TEAM_DAILY_ENABLED` · `TOWER_CHALLENGES_ENABLED` · `CRON_SECRET` | attribution quotidienne des défis d'équipe par GET /api/cron/tower-team-daily ET par le cron notification-executor (settleDueTowerChallenges) : le… | `true` · voir détail · voir détail | Lot B |
| `TOWER_ONBOARDING_PANEL_ENABLED` · `TOWER_DISCORD_WELCOME_CHANNEL_ID` · `TOWER_DISCORD_GUILD_ID` | panneau Discord à trois boutons (joueurs, soirées, Ascension), OFF par défaut ; exige TOWER_DISCORD_WELCOME_CHANNEL_ID et TOWER_DISCORD_GUILD_ID | voir détail · voir détail · voir détail | Lot G |
| `SESSION_CHRONICLES_ENABLED` | chronique texte des soirées DONE, éditée par le créateur et lisible selon l'accès privé à la soirée ; archive Lore paginée par serveur ; OFF par dé… | voir détail | Lot D |
| `TOURNAMENT_TEAMS_ENABLED` · `TOURNAMENT_SCORES_ENABLED` · `NOTIFICATION_EXECUTOR_ENABLED` | tournois par équipes inscrites sur /tournois/equipes (un tournoi par jeu, public ou privé sur invitation, 2 à 8 équipes inscrites par leur capitain… | voir détail · voir détail · voir détail | Lot C |
| `TOURNAMENT_PRIVATE_ENABLED` · `DISCORD_DM_TOURNAMENT_ENABLED` | option « Tournoi privé » du formulaire de tournoi individuel (décision du 18/11) ; ouvre seulement la CRÉATION : le filtre de lecture tournamentVis… | voir détail · voir détail | Lot J |
| `TOURNAMENT_PREDICTIONS_ENABLED` | pronostics immuables champion avant lancement et gagnant de match avant résultat ; membres actifs, sans mise ni gain XP ; OFF par défaut, migration… | voir détail | Lot E |
| `COMMUNITY_QUICK_POLLS_ENABLED` | sondages éclair par serveur dans Profil → Lore, membres actifs même isolation OFF, 2–6 options immuables, un choix modifiable jusqu’à échéance (7 j… | voir détail | Lot F |
| `COMMUNITY_GAME_GRAVEYARD_ENABLED` | cimetière et épitaphes des jeux par serveur dans Profil → Lore, sans retrait de bibliothèque ; lecture aux membres actifs, création/modification/re… | voir détail | Lot F |
| `COMMUNITY_EXPRESSIONS_ENABLED` | collection d’expressions et running gags par serveur dans Profil → Lore ; lecture aux membres actifs, création/modification/suppression réservées a… | voir détail | Lot F |
| `COMMUNITY_HIGHLIGHTS_ENABLED` | exploits/fails éditables par serveur, liens médias sans upload ; OFF par défaut, migration community_highlights. | voir détail | Lot F |
| `ACCOUNT_DELETION_ENABLED` | suppression et export de compte sur /profil/compte (lien dans /profil/parametres) ; la ligne User n'est JAMAIS supprimée (14 FK Restrict) mais ANON… | voir détail | Lot J |
| `PLAYER_MATCHING_ENABLED` | recherche de joueurs (cahier 12.2, 12.3) : langues, habitudes de jeu et ambiance déclarées dans /profil/parametres (facultatif, effaçable), filtres… | `true` | Lot C |
| `PROFILE_VISIBILITY_ENABLED` | un membre peut masquer son profil (liste Potes et fiches /potes/[id]/*, via canViewPote) ; les soirées, classements et autres pages partagées ne ch… | `true` | Lot C |
| `MEDIA_PRIVACY_ENABLED` · `LEGAL_PAGES_ENABLED` | vie privée des médias (src/lib/media-privacy.ts, lecture serveur, valeur exacte true). (1) Fiche jeu /jeux/[id] : la vidéo YouTube d'IGDB n'est plu… | voir détail · voir détail | Lot A1 |
| `HOSTING_ALERT_ENABLED` · `HOSTING_STORAGE_LIMIT_BYTES` | alerte avant saturation de l’hébergement gratuit (Q11–Q12, docs/HEBERGEMENT.md) : GET /api/cron/hosting-usage (CRON_SECRET fail-closed, aucun cron… | voir détail · voir détail | Lot I |
| `POTES_FRIENDS_ENABLED` | Potes = amis (cahier C128, décision de Maxime du 23/11/2026) : /potes ne liste que les AMIS ; demande d’ami à accepter (une ligne Friendship par pa… | `true` | Lot C |
| `PROFILE_CUSTOMIZATION_ENABLED` | personnalisation DÉCORATIVE du profil (couleurs/dégradés du pseudo, thèmes de carte, cadres et bannières animés, effets, titre sous le pseudo, vitr… | `true` | Lot C |
| `TEAM_RECRUITERS_ENABLED` · `EXPIRED` · `TEAM_APPLICATIONS_ENABLED` · `NOTIFICATION_EXECUTOR_ENABLED` | recruteurs d'équipe (2 au plus, nommés par le capitaine, acceptent/refusent les candidatures), MP de candidature uniquement au capitaine et aux rec… | voir détail · voir détail · voir détail · voir détail | Lot C |
| `GAME_LEVELS_ENABLED` · `PROFILE_VISIBILITY_ENABLED` | niveau de jeu auto-déclaré par jeu (Débutant, Intermédiaire, Confirmé, Compétitif ; 30 jeux max par membre), édité dans /profil/parametres et lu su… | `true` · `true` | Lot C |
| `GAME_LEVELS_MATCHMAKING_ENABLED` · `GAME_LEVELS_ENABLED` | utilise le niveau par jeu déclaré (GAME_LEVELS_ENABLED aussi requis) dans « Chercher un joueur » (tag et filtre « niveau minimum » sur l'auteur de… | `true` · `true` | Lot C |
| `GAME_LEVELS_ENABLED` · `PROFILE_VISIBILITY_ENABLED` | niveau de jeu auto-déclaré par jeu (Débutant, Intermédiaire, Avancé, Expert ; 30 jeux max par membre), édité dans /profil/parametres et lu sur la f… | `true` · `true` | Lot C |
| `TEAM_RECRUITMENT_CRITERIA_ENABLED` | objectifs et critères de recrutement structurés d’une équipe (objectifs, niveau minimum, micro, créneaux, plateformes, précisions), éditables par l… | voir détail | Lot E |
| `TEAM_APPLICATIONS_ENABLED` | candidatures d’équipe (message, acceptation/refus par le responsable, retrait par le candidat) sur /equipes/candidatures ; l’acceptation réutilise… | voir détail | Lot E |
| `DISCORD_TEAM_SPACES_ENABLED` · `NOTIFICATION_EXECUTOR_ENABLED` · `DISCORD_TEAM_SPACES_MAX_PER_COMMUNITY` | espaces Discord d’équipe — **option A du 18/11/2026** : salon textuel privé permanent **et** salon vocal privé permanent (type 2), tous deux privés… | `true` · voir détail · voir détail | Lot C |
| `DISCORD_COMMAND_REGISTRATION_ENABLED` · `DISCORD_COMMAND_REGISTRATION_SECRET` · `CRON_SECRET` | route serveur POST /api/admin/discord-commands (src/app/api/admin/discord-commands/route.ts, src/lib/discord-command-registration.ts), avec son int… | voir détail · voir détail · voir détail | Lot B |
| `DISCORD_PROJECT_COMMAND_ENABLED` · `DISCORD_PROJECT_WRITE_ENABLED` | /projet (discord-project-command.ts), façade sur les équipes de /equipe (mêmes services community-teams, 2 à 8 places, capitaine captainId ?? creat… | voir détail · voir détail | Lot G |
| `LEGAL_PAGES_ENABLED` · `LEGAL_PUBLISHER` · `LEGAL_PUBLICATION_DIRECTOR` · `LEGAL_CONTACT_EMAIL` · `LEGAL_MIN_AGE` | pages publiques mentions légales, confidentialité et conditions (src/app/{mentions-legales,confidentialite,conditions}, src/lib/legal-pages.ts) et… | voir détail · voir détail · voir détail · voir détail · voir détail | Lot J |
| `WEB_PUSH_ENABLED` · `WEB_PUSH_VAPID_SUBJECT` · `WEB_PUSH_VAPID_PUBLIC_KEY` · `WEB_PUSH_VAPID_PRIVATE_KEY` | Web Push uniquement après opt-in par appareil ; toutes les valeurs sont requises et le drapeau doit valoir true | voir détail · voir détail · voir détail · voir détail | Lot H |
| `DISCORD_CONNECTIONS_SCOPE_ENABLED` · `ADMIN_DISCORD_IDS` | propose, dans /profil/parametres, un import FACULTATIF des comptes liés Discord (scope OAuth connections, demandé seulement après consentement expl… | `true` · voir détail | Lot A2 |
| `GAME_PLATFORMS_ENABLED` | plateformes et crossplay déclarés sur la fiche jeu, /bibliotheque/plateformes (ajout rapide + populaires par plateforme), aucun défi solo/équipe im… | `true` | Lot C |
| `NOTIFICATION_CENTER_ENABLED` | page /notifications (centre dans l'app, filtre non lues, lecture individuelle) et opt-in explicite par jeu suivi (GamePingOptIn, notification in-ap… | `true` | Lot C |
| `SESSION_PREPARATION_ENABLED` | checklist de préparation individuelle sur les soirées planifiées (installation, mise à jour, micro et lobby) ; désactivée par défaut | voir détail | Lot D |
| `TEAM_RIVALRIES_ENABLED` | rivalités entre équipes (page /equipes/[id]/rivalites, 404 éteint) — défi proposé par le capitaine d'une équipe, accepté ou refusé par le capitaine… | voir détail | Lot E |
| `PROJECT_ORGANIZER_ENABLED` · `NOTIFICATION_EXECUTOR_ENABLED` | page /projets (404 éteint) : projets à organisateur distincts des équipes (participation illimitée), entrées validées une à une par l'organisateur,… | voir détail · voir détail | Lot C |
| `SESSION_VISIBILITY_ENABLED` · `NOTIFICATION_EXECUTOR_ENABLED` | soirées publique / sur candidature / privée (défaut PRIVATE = comportement actuel), coorganisateur unique, candidatures, liste d'attente par les pl… | `true` · voir détail | Lot C |
| `SESSION_VIDEO_ENABLED` · `SESSION_MEDIA_BLOB_TOKEN` | clips MP4 privés dans la galerie des soirées ; OFF par défaut, limite commune de 4 Mo et 8 médias, exige aussi SESSION_MEDIA_BLOB_TOKEN et l’activa… | voir détail · voir détail | Lot H |
| `DISCORD_PHOTOS_CHANNEL_ID` · `DISCORD_BOT_GUILD_ID` | lien « Ouvrir le salon » vers 📸・photos-soirées sur /sessions/[id] (décision Q6 du 23/11 : photos sur Discord, pas de galerie dans l’app) ; identif… | voir détail · voir détail | Lot H |
| `VOICE_PRESENCE_ENABLED` | intervalles vocaux associés à une soirée configurée ; OFF par défaut, exige guild/salons/session explicites et décision de consentement/rétention (… | voir détail | Lot H |
| `NOTIFICATION_EXECUTOR_ENABLED` | sans lui l'executor ne réclame ni n'envoie rien ({enabled:false}) | voir détail | Lot C |
| `GAME_PREPARATION_TIME_ENABLED` | affiche et autorise la saisie d'une durée estimée (1–10 080 minutes) sourcée sur la fiche jeu ; OFF par défaut | voir détail | Lot D |
| `FREE_GAME_FEED_ENABLED` | ajoute au catalogue de jeux gratuits les offres GamerPower filtrées pour Steam/Epic ; attribution affichée, les conditions et la région restent à v… | voir détail | Lot F |
| `DISCORD_BOT_FREE_GAME_ANNOUNCE_ENABLED` · `FREE_GAME_FEED_ENABLED` · `COMMUNITY_CHANNELS_ENABLED` · `NOTIFICATION_EXECUTOR_ENABLED` | autorise l'ajout planifié des offres gratuites à l'outbox Discord ; OFF par défaut, exige aussi FREE_GAME_FEED_ENABLED, COMMUNITY_CHANNELS_ENABLED,… | voir détail · voir détail · voir détail · voir détail | Lot C |
| `PLAYER_CLASSIFIED_FORUM_RELAY_ENABLED` · `NOTIFICATION_EXECUTOR_ENABLED` · `DISCORD_BOT_TOKEN` | relais des annonces de joueurs vers UN seul post du forum 🔎・recherche-de-joueurs (D3, 26/11/2026 ; src/lib/player-classified-forum*.ts), fermé à l… | voir détail · voir détail · voir détail | Lot C |
| `WHO_PLAYS_TONIGHT_ENABLED` | page /ce-soir « Qui joue ce soir ? » : un membre se déclare dispo en un clic pour 1 à 3 jeux (petites annonces PlayerClassified au préfixe « 🟢 Dis… | `true` | Lot C |
| `CALENDAR_SUBSCRIPTIONS_ENABLED` | abonnement iCal privé et révocable par serveur depuis /calendrier; migration calendar_feed_tokens, membre et communauté ACTIVE requis à chaque lect… | voir détail | Lot D |
| `TOWER_SEASON_AWARDS_ENABLED` · `TOWER_CHALLENGES_ENABLED` | à la clôture de saison, attribution AUTOMATIQUE (cron protégé notification-executor, après la clôture des défis) d’un titre et d’un cadre cosmétiqu… | `true` · voir détail | Lot B |
| `TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED` · `TOWER_SEASON_AWARDS_APPROVER_DISCORD_ID` · `TOWER_DISCORD_HALL_OF_FAME_CHANNEL_ID` · `TOWER_SEASON_CHAMPION_ROLE_ID` · `TOWER_SEASON_AWARDS_ENABLED` · `TOWER_CHALLENGES_ENABLED` · `NOTIFICATION_EXECUTOR_ENABLED` | annonce du podium de saison (C050, PR 2). Quand un podium est attribué et que announcedAt est nul, UN MP part à l’approbateur (Maxime) par la file,… | voir détail · voir détail · voir détail · voir détail · `true` · voir détail · voir détail | Lot B |
| `TOWER_CHALLENGE_PROPOSALS_ENABLED` · `TOWER_SEASON_AWARDS_ENABLED` · `TOWER_CHALLENGES_ENABLED` | propositions de défis solo par les joueurs Ranker et High Ranker (≥ 30 étages gagnés) sur /tower/propositions, validées par les OWNER/ADMIN sur /ad… | `true` · `true` · voir détail | Lot B |
| `TOWER_CHALLENGE_REPLACEMENT_ENABLED` · `TOWER_CHALLENGES_ENABLED` | un joueur remplace une fois son défi solo en cours (à réaliser, non expiré) quand la définition exige un jeu absent de sa bibliothèque (UserGame.ow… | `true` · voir détail | Lot B |
| `TOWER_IRREGULAR_GRANTS_ENABLED` · `DISCORD_BOOSTERS_ENABLED` · `TOWER_IRREGULAR_DISCORD_ROLE_ID` · `TOWER_CHALLENGES_ENABLED` | grade Irregular (prestige, aucun droit de modération, aucun rôle Discord) attribué ou retiré à la main par les OWNER/ADMIN de la communauté sur /ad… | `true` · `true` · voir détail · voir détail | Lot B |
| `TOWER_CHALLENGES_ENABLED` | active les parcours de défis uniquement avec le drapeau communautaire towerChallengesEnabled, membre actif et migration dédiée ; OFF par défaut | voir détail | Lot B |
| `TOWER_DISCORD_ANNOUNCE_ENABLED` · `NOTIFICATION_EXECUTOR_ENABLED` | verrou supplémentaire des annonces de preuve avec consentement et des réussites vers les salons configurés ; réutilise NOTIFICATION_EXECUTOR_ENABLE… | voir détail · voir détail | Lot C |
| `TOWER_STEAM_AUTOVALIDATE_ENABLED` · `CRON_SECRET` · `TOWER_CHALLENGES_ENABLED` · `TOWER_DISCORD_ANNOUNCE_ENABLED` · `NOTIFICATION_EXECUTOR_ENABLED` · `STEAM_API_KEY` | validation automatique des défis solo « mesurables Steam » (temps de jeu ou succès depuis l’attribution) par /api/cron/tower-steam-autovalidate (pr… | `true` · voir détail · voir détail · voir détail · voir détail · voir détail | Lot B |
| `TOWER_DISCORD_VOTES_ENABLED` · `TOWER_DISCORD_ANNOUNCE_ENABLED` · `NOTIFICATION_EXECUTOR_ENABLED` | votes de preuves Tower par boutons ✅/❌ : message public mis à jour via la file (compteur de votants, boutons retirés au résultat) + un fil de discu… | voir détail · voir détail · voir détail | Lot B |
| `TEAM_CAPTAIN_HANDOVER_ENABLED` · `TEAM_CAPTAIN_HANDOVER_MODE` · `MODE` · `CRON_SECRET` | maintenance des capitaines inactifs 14 jours (successeur : recruteur actif, sinon membre actif le plus ancien ; chaque passation journalisée team.c… | voir détail · voir détail · voir détail · voir détail | Lot B |
| `TOWER_DISCORD_COMMANDS_CHANNEL_ID` · `TOWER_DISCORD_CHANNEL_ID` | second salon autorisé pour les commandes /tower et leurs boutons (#🤖・commandes-bot), en plus de TOWER_DISCORD_CHANNEL_ID (#⚡・épreuves) ; absent ou… | voir détail · voir détail | Lot B |
| `TOWER_DISCORD_GUILD_ID` · `TOWER_DISCORD_CHANNEL_ID` · `TOWER_DISCORD_GENERAL_CHANNEL_ID` | identifiants de serveur, défis et annonces | voir détail · voir détail · voir détail | Lot B |
| `SESSION_SERIES_CANCEL_ENABLED` | associe les nouvelles séries récurrentes et permet à leur créateur d’annuler les occurrences futures en vote/planifiées après confirmation; migrati… | voir détail | Lot D |
| `DISCORD_BOT_SESSION_ANNOUNCE_ENABLED` · `DISCORD_BOT_TOURNAMENT_ANNOUNCE_ENABLED` · `DISCORD_BOT_GUILD_ID` | annonces soirées / tournois via le bot ; exigent aussi DISCORD_BOT_GUILD_ID et le salon (…_SESSION_CHANNEL_ID / …_TOURNAMENT_CHANNEL_ID) | voir détail · voir détail · voir détail | Lot J |
| `DISCORD_BOT_INSTANT_SESSION_INVITE_ENABLED` | invitation « Jouer maintenant » par MP (aucun salon requis) | voir détail | Lot D |
| `COMMUNITY_AUTO_CREATE_ENABLED` · `DISCORD_APP_PUBLIC_KEY` | création automatique de communautés PENDING (webhook d'événements Discord « application autorisée » + cron community-guild-sync) ; exige DISCORD_AP… | voir détail · voir détail | Lot J |
| `COMMUNITY_SETUP_COMMAND_ENABLED` · `DISCORD_APP_PUBLIC_KEY` | commande Discord /gamenight setup (permission « Gérer le serveur », endpoint /api/discord/interactions) qui active la communauté de son serveur san… | voir détail · voir détail | Lot J |
| `COMMUNITY_CHANNELS_ENABLED` | salons d'annonce par communauté (CommunityChannelConfig) pour soirées et tournois ; éteint = variables DISCORD_BOT_* seules, allumé = repli sur ell… | voir détail | Lot J |
| `COMMUNITY_ISOLATION_ENABLED` | COMMUNITY_ISOLATION_ENABLED active les filtres communautaires étendus ; la garde d’accès Membership aux données collectives de default reste appliq… | voir détail | Lot J |
| `COMMUNITY_PICKER_ENABLED` | sélecteur de serveur /serveurs (0 serveur = message, 1 = redirection, plusieurs = choix) et porte sur accueil, /sessions, /tournois, /classement ;… | voir détail | Lot J |
| `COMMUNITY_ADMIN_ENABLED` · `COMMUNITY_CHANNELS_ENABLED` | onglet « Communautés » de /admin (admins) : activer une communauté PENDING et choisir ses salons SESSION / TOURNAMENT, vérifiés auprès de Discord ;… | voir détail · voir détail | Lot A2 |
| `DISCORD_DM_SESSION_ENABLED` · `DISCORD_DM_TOURNAMENT_ENABLED` · `DISCORD_DM_ROULETTE_ENABLED` | création de nouveaux MP (les MP déjà en file sont traités) ; les MP de soirée exigent aussi le chemin bot soirées | voir détail · voir détail · voir détail | Lot J |
| `DISCORD_BOOSTERS_ENABLED` · `NOTIFICATION_EXECUTOR_ENABLED` | soutiens Nitro, cosmétique + 10 % d’XP (décision du 30/11/2026 : applyBoosterXpBonus dans awardXp, arrondi demi vers le haut, lu dans BoosterSuppor… | `true` · voir détail | Lot C |
| `DISCORD_REPORT_COMMAND_ENABLED` · `DISCORD_REPORT_STAFF_CHANNEL_ID` · `NOTIFICATION_EXECUTOR_ENABLED` | commande contextuelle « Signaler » (clic droit sur un message, type 3, manifeste scripts/discord-commands.json, rien enregistré) : un membre actif… | voir détail · voir détail · voir détail | Lot C |
| `DISCORD_ROLE_AUTOCREATE_ENABLED` · `DISCORD_ROLE_MAX_GUILD_ROLES` · `DISCORD_ROLE_COMMAND_ENABLED` · `NOTIFICATION_EXECUTOR_ENABLED` | /role crée le rôle de jeu absent PAR LA FILE (jamais en direct) : demande DiscordRoleRequest (PENDING) + événement ADMIN ROLE_AUTOCREATE exécuté pa… | `true` · voir détail · `true` · voir détail | Lot C |
| `ADMIN_DASHBOARD_V2_ENABLED` | tableau de bord staff /admin/tableau-de-bord (lecture seule, ADMIN seulement via requireAdmin, éteint = 404, sans migration, aucune écriture base n… | `true` | Lot A1 |
| `DISCORD_ROLE_COMMAND_ENABLED` · `DISCORD_ROLE_SELF_CREATION_ENABLED` · `DISCORD_PROFILE_COMMAND_ENABLED` · `DISCORD_BOOSTER_ENABLED` · `DISCORD_ROLE_AUTOCREATE_ENABLED` | commandes Discord /role, /profil et /boost (déclaration séparée) ; …_ROLE_SELF_CREATION ouvre la création directe d'un rôle de jeu absent (fermée t… | `true` · voir détail · voir détail · voir détail · `true` | Lot G |
| `DISCORD_PROFILE_VISUALS_ENABLED` · `DISCORD_PROFILE_COMMAND_ENABLED` | rendu visuel enrichi de /profil (bannière HTTPS validée, couleur, tags, titre, styles et vitrine équipés) en plus du texte habituel ; ouvre seuleme… | voir détail · voir détail | Lot G |
| `BANNER_ANIMATION_LEVEL_ENABLED` | bannière de profil animée seulement à partir du niveau 5 ; avant, image fixe servie par /api/profile-banner/[userId] (site et embed Discord) ; sans migration, OFF par défaut | non relevée | Lot C |
| `DISCORD_GAME_VOTE_ACTIVITY_ENABLED` · `DISCORD_CLIENT_ID` · `DISCORD_CLIENT_SECRET` · `DISCORD_ACTIVITY_REDIRECT_URI` · `NEXT_PUBLIC_DISCORD_ACTIVITY_CLIENT_ID` | Activity Discord « vote de jeu » (C099, /discord/activity) : vote coopératif limité à l'instance d'Activity courante, un vote modifiable par person… | voir détail · voir détail · voir détail · voir détail · voir détail | Lot G |
| `DISCORD_THREAD_CLEANUP_ENABLED` · `DISCORD_THREAD_CLEANUP_MODE` | archivage/suppression des fils (dry-run sauf execute) | voir détail · voir détail | Lot J |
| `DISCORD_THREAD_CLOSE_ON_END_ENABLED` | archive le fil dès la fin (au lieu du cron suivant) ; exige aussi le nettoyage ci-dessus en execute | voir détail | Lot J |
| `RETENTION_CLEANUP_ENABLED` · `RETENTION_CLEANUP_MODE` | purge de rétention (dry-run sauf execute) | voir détail · voir détail | Lot H |
| `STEAM_NOW_PLAYING_ENABLED` | indicateur « En jeu » sur /potes (un appel GetPlayerSummaries groupé dans steam-library-sync) ; exige la migration steam_now_playing | voir détail | Lot J |
| `STEAM_PLAY_XP_ENABLED` | XP gagnée en jouant sur Steam (R01) : échantillons dans le passage existant de steam-library-sync, règlement par heure ; exige la migration steam_play_xp | voir détail | Lot J |
| `TCG_ENABLED` | jeu de cartes (T04) : boosters gratuits par jour joué et par soirée validée, achat avec le solde d'XP, ouverture ; exige la migration tcg_cartes_boosters | voir détail | Lot J |
| `TCG_USAGES_ENABLED` | usages des cartes (T06) : album en lecture, puis avatar / vitrine du profil et boost d'XP temporaire (PR suivantes) ; exige `TCG_ENABLED` | voir détail | Lot J |
| `SHOP_ROTATION_ENABLED` | boutique tournante (V03) : remplissage automatique de la semaine, publié à la première lecture, et aperçu de la suivante ; exige les migrations shop_offer, shop_purchase, card_grant_ledger et shop_purchase_quantity | voir détail | Lot J |
| `SEASON_PASS_ENABLED` | pass de saison gratuit (S01) : points, récupération des paliers et attribution de fin de saison ; écran `/pass` (V6) ; exige la migration season_pass | Non vérifiée | À définir |
| `IDEA_BOX_ENABLED` | boîte à idées (V02) : proposer, soutenir, trier, états réservés aux admins ; écran `/idees` (V6, #1034) ; exige la migration idea_box | Non vérifiée | À définir |
| `NEW_DESIGN_ENABLED` | nouveau design V5.2 : thème clair ou sombre, couleur du joueur, navigation, page `/apparence` et accueil ; affichage seul, sans migration | voir détail | Lot A |
| `V6_ENABLED` | cadre et écrans V6, nécessite aussi `NEW_DESIGN_ENABLED` | Non vérifiée | À définir |
| `MISSIONS_ENABLED` | missions du jour et de la semaine (R08), progression sur les évènements existants ; exige les migrations missions_modele et missions_coffre | voir détail | Lot J |
| `PAGE_TITLES_ENABLED` | titres d'onglet par page (gabarit %s · GameNight) ; éteint = titre global seul | voir détail | Lot A1 |
| `GUIDE_V2_ENABLED` | sections « Jouer maintenant » et « Tournois » dans /guide | voir détail | Lot A1 |
| `LAUNCH_TEXTS_ENABLED` · `DISCORD_INVITE_URL` · `VOICE_PRESENCE_ENABLED` | textes d'ouverture (audit V3-02, V3-12, V3-18), sans migration, OFF par défaut (éteint = rendu identique) : page de connexion (LoginLanding, donc a… | voir détail · voir détail · voir détail | Lot A1 |
| `NAV_TOWER_ENABLED` | lien « The Tower » (/tower) dans la barre latérale (groupe « La communauté ») et le menu mobile (tiroir) ; la barre basse mobile reste à six onglet… | voir détail | Lot A1 |
| `TOURNAMENT_SCORES_ENABLED` | saisie facultative des scores de match (bracket seulement, ni annonces ni MP) ; exige la migration tournament_match_scores | voir détail | Lot E |
| `VOTE_VETO_ENABLED` | veto au vote de jeu (1 par personne et par soirée, remplaçable ; un jeu vetoé n'est ni retenu ni tiré ; veto refusé s'il ne reste aucun jeu candida… | voir détail | Lot D |
| `ROULETTE_PLAYER_FILTER_ENABLED` | roulette (asynchrone et instantanée) : ne tire que les jeux qui acceptent le nombre de joueurs inscrits, repli sur toutes les entrées si aucune ne… | voir détail | Lot D |
| `MIGRATION_GATE_ENFORCE` · `MIGRATION_GATE_DATABASE_URL` · `DATABASE_URL` | garde de build Production (scripts/assert-migrations-applied.mjs) ; exactement true = le build échoue si une migration du commit n'est pas appliqué… | voir détail · voir détail · voir détail | — |
| `TOWER_DISCORD_PREFLIGHT_ENABLED` · `DISCORD_BOT_GUILD_ID` | GET /api/admin/tower-preflight (admins) : inventaire en lecture seule des salons du serveur DISCORD_BOT_GUILD_ID ; éteint = 404, jamais d’écriture… | voir détail · voir détail | Lot J |
| `POTE_FAVORITES_ENABLED` | favoris personnels de Potes : épingler un membre pour le retrouver vite (200 au plus), liste « Mes favoris » sur /potes ; table PoteFavorite ; aucune notification, aucune demande d'ami ; OFF par défaut | `true` (recette A37 du 14/12/2026) | Lot C |
| `POTE_AFFINITY_ENABLED` | affinité entre potes (R09, première étape) : pourcentage de jeux possédés en commun et liste des jeux communs sur la fiche /potes/[id] ; sans migration ; OFF par défaut | non relevée | Lot C |
| `TOWER_VOTE_EARLY_CLOSE_ENABLED` | PROPOSITION à valider par Maxime : clôture anticipée en validation d'un défi Tower après 1 h si le quorum est atteint et qu'aucun vote ❌ n'est présent ; sans migration ; OFF par défaut | non relevée | Lot B |

**Valeurs Production** : relevé du 27/11/2026 (voir l'en-tête de ce fichier). « voir détail » signifie
qu'aucun relevé ne donne la valeur : ne jamais la supposer, la lire dans Vercel avant d'agir.

### Détail intégral de chaque interrupteur

- `TOWER_TEAM_DAILY_ENABLED` : attribution quotidienne des défis d'équipe par `GET /api/cron/tower-team-daily` ET par le cron `notification-executor` (`settleDueTowerChallenges`) : le garde est dans le service unique `assignDailyTowerTeamChallenges` (`src/lib/tower-team-daily.ts`), donc éteint = AUCUNE nouvelle attribution d'équipe par aucun des deux (les défis déjà attribués ne sont pas touchés ; le bouton Discord « Défi d'équipe » ne crée plus rien non plus (statut DISABLED), un défi déjà attribué reste consultable), OFF par défaut ; exige aussi `TOWER_CHALLENGES_ENABLED`, les flags communautaires et `CRON_SECRET`. Preview bloquée ; horaire cible 18:00 Europe/Paris (décision du 17/11/2026), cadence externe à vérifier, aucun cron créé automatiquement.
- `TOWER_ONBOARDING_PANEL_ENABLED` : panneau Discord à trois boutons (joueurs, soirées, Ascension), OFF par défaut ; exige `TOWER_DISCORD_WELCOME_CHANNEL_ID` et `TOWER_DISCORD_GUILD_ID`. Publication uniquement par un workflow autorisé distinct, aucun auto-envoi ; Preview bloquée. Les réponses aux boutons restent privées et ne changent aucun rôle.
- `SESSION_CHRONICLES_ENABLED` : chronique texte des soirées DONE, éditée par le créateur et lisible selon l'accès privé à la soirée ; archive Lore paginée par serveur ; OFF par défaut, migration `session_chronicles`. Toute chronique non vide bloque la purge automatique même flag OFF ; suppression volontaire inchangée.
- `TOURNAMENT_TEAMS_ENABLED` : tournois par équipes inscrites sur `/tournois/equipes` (un tournoi par jeu, public ou privé sur invitation, 2 à 8 équipes inscrites par leur capitaine, bracket et XP existants ; exactement 5 équipes = poule unique, 10 matchs en 5 journées, classement, migration `tournament_team_round_robin`) ; résultat confirmé par les deux capitaines, désaccord tranché par l'organisateur ou un ADMIN/OWNER 24 h après la dernière déclaration (sans aucune déclaration : 48 h après l'ouverture du match, `TournamentMatch.scheduledAt`, instant réel ; en poule, fenêtre par journée W = 48 h : la journée d s'ouvre à lancement + (d − 1) × 48 h, `roundDayOpensAt`, et AUCUNE déclaration (`not_open`) ni arbitrage avant l'ouverture de sa journée) ; MP ciblés (invitation, lancement, confirmation, relance 12 h, désaccord) via la file, jamais d'annonce publique ni de mention ; compatible `TOURNAMENT_SCORES_ENABLED` ; cron `GET /api/cron/tournament-teams` (relance, lancement à l'échéance) ; exige `communityTeamsEnabled` ; MP : aussi `NOTIFICATION_EXECUTOR_ENABLED` et le jeton du bot ; OFF par défaut, migration `tournament_teams` (docs/TOURNOIS_EQUIPES.md).
- `TOURNAMENT_PRIVATE_ENABLED` : option « Tournoi privé » du formulaire de tournoi individuel (décision du 18/11) ; ouvre seulement la CRÉATION : le filtre de lecture `tournamentVisibleWhere` (`src/lib/tournament-private.ts`) est TOUJOURS appliqué (échec fermé). Privé = visible et rejoignable seulement par le créateur et les invités cochés (`Tournament.inviteeIds`, au moins un), 404 pour les autres, absent des listes, de l'accueil, des commandes Discord et des propositions ; jamais d'annonce publique (ni salon, ni fil, ni webhook), seulement un MP d'invitation (`DISCORD_DM_TOURNAMENT_ENABLED`) ; tout nouveau lecteur de `Tournament` ajoute `AND: [tournamentVisibleWhere(viewerId)]` ; OFF par défaut, migration `20261130110000_tournament_private` (additive, défaut public).
- `TOURNAMENT_PREDICTIONS_ENABLED` : pronostics immuables champion avant lancement et gagnant de match avant résultat ; membres actifs, sans mise ni gain XP ; OFF par défaut, migration `tournament_predictions`
- `COMMUNITY_QUICK_POLLS_ENABLED` : sondages éclair par serveur dans Profil → Lore, membres actifs même isolation OFF, 2–6 options immuables, un choix modifiable jusqu’à échéance (7 jours max), résultats agrégés ; aucune notification/XP ; migration `community_quick_polls`, OFF par défaut
- `COMMUNITY_GAME_GRAVEYARD_ENABLED` : cimetière et épitaphes des jeux par serveur dans Profil → Lore, sans retrait de bibliothèque ; lecture aux membres actifs, création/modification/retrait réservés aux ADMIN/OWNER communautaires, même pour l’auteur ; exige la migration `community_game_epitaphs` ; OFF par défaut
- `COMMUNITY_EXPRESSIONS_ENABLED` : collection d’expressions et running gags par serveur dans Profil → Lore ; lecture aux membres actifs, création/modification/suppression réservées aux ADMIN/OWNER communautaires, même pour l’auteur et isolation éteinte ; exige la migration `community_expressions` ; OFF par défaut
- `COMMUNITY_HIGHLIGHTS_ENABLED` : exploits/fails éditables par serveur, liens médias sans upload ; OFF par défaut, migration `community_highlights`.
- `ACCOUNT_DELETION_ENABLED` : suppression et export de compte sur `/profil/compte` (lien dans `/profil/parametres`) ; la ligne `User` n'est JAMAIS supprimée (14 FK Restrict) mais ANONYMISÉE (`deleted:<id>`, « Ancien membre », jetons/plateformes/Steam effacés, sessions invalidées, ancien `discordId` libéré : une reconnexion crée un nouveau compte) ; données personnelles supprimées, contenus collectifs (soirées, tournois, équipes) conservés sans lien identifiant, fichiers Blob (bannière, galerie) supprimés AVANT la transaction (échec = refus, base intacte), pseudo neutralisé dans les textes d'autres lignes ; refus explicite si dernier OWNER ACTIF d'une communauté ; confirmation forte (pseudo ou SUPPRIMER) ; export JSON `GET /api/compte/export` (sa personne seulement, sans jetons ni clés push ni identifiants d'autrui) ; flag éteint = 404 côté serveur (page, export, action) ; aucun appel Discord (messages déjà publiés à retirer à la main) ; classement de CHAQUE relation vers `User` dans `src/lib/account-deletion-plan.ts`, gardé par `account-deletion-plan.test.ts` (toute nouvelle relation non classée fait échouer le test) ; migration `20261121100000_account_deletion_log` (table de journal sans donnée personnelle, à appliquer AVANT d'allumer) ; OFF par défaut (docs/SUPPRESSION_COMPTE.md).
- `PLAYER_MATCHING_ENABLED` : recherche de joueurs (cahier 12.2, 12.3) : langues, habitudes de jeu et ambiance déclarées dans `/profil/parametres` (facultatif, effaçable), filtres langue/habitude/ambiance/centre d’intérêt dans `/potes` et carte « Partenaires compatibles » (score transparent sans IA : jeu possédé en commun obligatoire + un autre point commun, 5 au plus) calculée UNIQUEMENT parmi les potes déjà listés (communauté + `profileVisibilityWhere`), jamais si son propre profil est masqué ; affichage sur `/potes/[id]` après `canViewPote` ; données effacées à la suppression du compte et exportées ; aucune notification ; migration `20261123120000_player_matching_profile` ; OFF par défaut.
- `PROFILE_VISIBILITY_ENABLED` : un membre peut masquer son profil (liste Potes et fiches `/potes/[id]/*`, via `canViewPote`) ; les soirées, classements et autres pages partagées ne changent pas ; sans ligne = visible ; migration `profile_visibility` ; OFF par défaut.
- `MEDIA_PRIVACY_ENABLED` : vie privée des médias (`src/lib/media-privacy.ts`, lecture serveur, valeur exacte `true`). (1) Fiche jeu `/jeux/[id]` : la vidéo YouTube d'IGDB n'est plus embarquée d'office ; un bloc statique (sans vignette distante, aucune requête vers YouTube ni i.ytimg.com) dit « Cette vidéo vient de YouTube (Google) ; ton adresse IP lui sera transmise » et l'iframe `youtube-nocookie.com` (`loading="lazy"`) ne se charge qu'après le clic sur « Afficher la vidéo » (`GameTrailer`, `TrailerConsentEmbed`). (2) Galerie des soirées : case obligatoire distincte `consentPeople` (« Je confirme avoir l'accord des personnes reconnaissables ou audibles ; elles peuvent demander le retrait du média »), exigée côté serveur par `uploadSessionGalleryImageAction` en plus du consentement d'accès existant, et rappel de la demande de retrait (créateur, administrateur, lien `/mentions-legales` si `LEGAL_PAGES_ENABLED`) ; aucune colonne ajoutée, le consentement existant reste la preuve. Éteint = comportement identique à l'historique (iframe immédiate, case unique) ; sans migration ; OFF par défaut (docs/SOIREE_ACTIVATION.md § 9 quater).
- `HOSTING_ALERT_ENABLED` : alerte avant saturation de l’hébergement gratuit (Q11–Q12, docs/HEBERGEMENT.md) : `GET /api/cron/hosting-usage` (CRON_SECRET fail-closed, aucun cron créé, lecture seule) mesure la taille de la base par SQL (`pg_database_size`), répond 200 sous 70 % de la limite (1 Go, `HOSTING_STORAGE_LIMIT_BYTES` pour la corriger) et **503 `{status:"alert"}` au-delà** : le moniteur externe (cron-job.org) prévient alors par e-mail, sans Discord ; une mesure illisible répond aussi 503 ; le temps de calcul Neon n’est mesuré qu’avec `HOSTING_COMPUTE_ENABLED=true`, `NEON_API_URL`, `NEON_API_KEY` et `NEON_PROJECT_ID` (pas de clé en lecture seule : risque décrit dans docs/HEBERGEMENT.md) ; sinon relevé à la main chaque semaine ; sans migration ; OFF par défaut.
- `POTES_FRIENDS_ENABLED` : Potes = amis (cahier C128, décision de Maxime du 23/11/2026) : `/potes` ne liste que les AMIS ; demande d’ami à accepter (une ligne `Friendship` par paire, `pairKey`), refus silencieux (le demandeur voit « envoyée », aucune notification), recherche par pseudo parmi les membres actifs de la communauté active (2 à 32 caractères, jamais soi, jamais un profil masqué ni un autre serveur), 20 demandes par jour et par personne ; un membre visible mais non ami (`getPoteAccess` = `stranger`) n’a qu’une fiche réduite (pseudo, état de la demande, ses soirées à venir : publique = à rejoindre, sur candidature, privée = seulement comptée « sur invitation », jamais de détail) et `canViewPote` est faux pour lui (sous-pages et données du profil en 404) ; éteint, tout membre visible reste visible comme avant et la table n’est jamais lue ; compte supprimé : amitiés supprimées ; migration `20261123150000_friendships` (docs/POTES_AMIS.md) ; OFF par défaut.
- `PROFILE_CUSTOMIZATION_ENABLED` : personnalisation DÉCORATIVE du profil (couleurs/dégradés du pseudo, thèmes de carte, cadres et bannières animés, effets, titre sous le pseudo, vitrine de 3 à 6 badges, effets d’entrée) sur `/profil/personnalisation`, rendue sur `/profil` et `/potes/[id]` seulement après `canViewPote` (profil masqué = rien lu) ; aucun avantage de jeu (ni étage, ni XP, ni priorité). Obtention : boutique XP (débite `xpBalance` seul ; plus aucune bannière en vente depuis décembre 2026, les acheteurs gardent la leur), éléments GAGNÉS non achetables (étages, grades, saisons, tournois, défis ; `ProfileEntitlement`), exclusifs boosters = boost actif (`BoosterSupport.boosting`, depuis le 30/11/2026) ou drapeau d’éligibilité `booster-support` (source BOOSTER) ; l’entitlement n’implémente aucun paiement (source PREMIUM réservée, refusée). Effets coupés par la préférence du spectateur et par `prefers-reduced-motion` ; CSS seul. Voir docs/PROFIL_PERSONNALISATION.md ; migration `20261118131300_profile_customization` ; OFF par défaut.
- `TEAM_RECRUITERS_ENABLED` : recruteurs d'équipe (2 au plus, nommés par le capitaine, acceptent/refusent les candidatures), MP de candidature uniquement au capitaine et aux recruteurs (via la file, jamais au candidat), relance unique à 48 h, expiration à 7 jours (`EXPIRED`, sans pénalité) par `GET /api/cron/team-applications`, retrait des accès d'équipe des membres non actifs, invités de tournoi d'une autre équipe (le joueur garde son équipe principale) ; exige `TEAM_APPLICATIONS_ENABLED` ; MP : aussi `NOTIFICATION_EXECUTOR_ENABLED` et le jeton du bot ; OFF par défaut, migration `team_recruiters_guest` (docs/EQUIPES_RECRUTEURS.md).
- `GAME_LEVELS_ENABLED` : niveau de jeu auto-déclaré par jeu (Débutant, Intermédiaire, Confirmé, Compétitif ; 30 jeux max par membre), édité dans `/profil/parametres` et lu sur la fiche `/potes/[id]` uniquement via `canViewPote` (communauté du lecteur, profil non masqué si `PROFILE_VISIBILITY_ENABLED`) ; table jamais lue flag éteint ; aucune notification ; OFF par défaut, migration `user_game_levels`.
- `GAME_LEVELS_MATCHMAKING_ENABLED` : utilise le niveau par jeu déclaré (`GAME_LEVELS_ENABLED` aussi requis) dans « Chercher un joueur » (tag et filtre « niveau minimum » sur l'auteur de l'annonce pour son jeu) et pour apparier les équipes de 2 des tournois par équipes aléatoires (fort avec faible) ; profils masqués jamais exposés ; interface prête pour un rang importé (`source` DECLARED|IMPORTED, rien d'importé) ; sans migration ; OFF par défaut (docs/NIVEAU_JEU_MATCHMAKING.md).
- `GAME_LEVELS_ENABLED` : niveau de jeu auto-déclaré par jeu (Débutant, Intermédiaire, Avancé, Expert ; 30 jeux max par membre), édité dans `/profil/parametres` et lu sur la fiche `/potes/[id]` uniquement via `canViewPote` (communauté du lecteur, profil non masqué si `PROFILE_VISIBILITY_ENABLED`) ; table jamais lue flag éteint ; filtre « niveau minimum/exact d’un jeu choisi » et tag « niveau » dans `/joueurs`, `/potes` et `/joueurs chercher niveau:` (profils masqués jamais trouvés ni révélés, niveau sans jeu refusé) ; aucune notification ; OFF par défaut, migration `user_game_levels`.
- `TEAM_RECRUITMENT_CRITERIA_ENABLED` : objectifs et critères de recrutement structurés d’une équipe (objectifs, niveau minimum, micro, créneaux, plateformes, précisions), éditables par le capitaine dans `/equipes/gestion` et affichés sur `/equipes` et `/equipes/candidatures` ; exige aussi `communityTeamsEnabled` ; aucune notification ; table lue seulement flag allumé ; OFF par défaut, migration `team_recruitment_criteria`.
- `TEAM_APPLICATIONS_ENABLED` : candidatures d’équipe (message, acceptation/refus par le responsable, retrait par le candidat) sur `/equipes/candidatures` ; l’acceptation réutilise `joinCommunityTeam` ; exige aussi `communityTeamsEnabled` ; aucune notification ; OFF par défaut, migration `team_applications`.
- `DISCORD_TEAM_SPACES_ENABLED` : espaces Discord d’équipe — **option A du 18/11/2026** : salon textuel privé permanent **et** salon vocal privé permanent (type 2), tous deux privés (Voir les salons refusé à @everyone ; **aucun rôle d’équipe n’est créé** : chaque membre actif reçoit directement, membre par membre, Voir + Envoyer les messages + Lire l’historique sur le textuel, Voir + Connexion + Parler sur le vocal — jamais d’administration ; un membre sortant est retiré des deux salons), un salon textuel et un vocal créés AUTOMATIQUEMENT à la création de l’équipe (`DiscordTeamSpace`). Cycle de vie : sans membre, l’équipe est archivée par la réconciliation (les deux salons renommés `archive-…`, restaurés au retour d’un membre) ; à la dissolution (dernier membre, avec confirmation), les deux salons sont **SUPPRIMÉS** après revérification (aucun signalement ouvert sur les salons, aucun défi Tower en cours ni contestation ouverte ; sinon ils restent et le balayage `sweepDissolvedTeamSpaces` réessaie). Aucune écriture directe : création d’équipe, `/projet espace`, `/equipe rejoindre`, `/projet rejoindre|quitter` et les actions web enfilent un `NotificationEvent` ADMIN de type TEAM_SPACE_SYNC (`discord-team-space-queue.ts`) exécuté par l’executor (action `sync_team_space`, `discord-team-space-runner.ts`). Exige aussi `NOTIFICATION_EXECUTOR_ENABLED`, le jeton du bot, `communityTeamsEnabled` et un serveur Discord relié. Quota produit `DISCORD_TEAM_SPACES_MAX_PER_COMMUNITY` (**défaut 20**, max 200) : il ne compte que les espaces ACTIFS, **ni les archivés ni les supprimés**. Justification du défaut : 2 salons par équipe, donc 20 équipes = 40 salons = 8 % des 500 salons du serveur, très en dessous de l’alerte à 80 % (400 salons) ; le plafond dur de 200 équipes = 400 salons correspond exactement à ce seuil d’alerte. Le planificateur refuse en plus (`capacity`) toute création qui ferait dépasser 500 salons sur le serveur (la limite de 250 rôles ne s’applique pas : aucun rôle d’équipe) et signale le seuil d’alerte à 80 %. Équipe sans espace (quota atteint ou création en échec) : son capitaine est prévenu sur `/equipes` (message sans détail technique) et elle est reprise AUTOMATIQUEMENT quand une place se libère par `sweepPendingTeamSpaces` (cron des rappels, file seulement, aucun message Discord) : ordre d’ancienneté de l’équipe (la plus ancienne d’abord), au plus 3 créations par passage, jamais de doublon (demande dédoublonnée, lien relu), une demande n’est pas refaite avant 30 minutes. OFF par défaut, migrations `20261118110000_discord_team_space` puis `20261118110100_discord_team_space_voice` (sans elles : `migration_required`, aucune écriture Discord).
- `DISCORD_COMMAND_REGISTRATION_ENABLED` + `DISCORD_COMMAND_REGISTRATION_SECRET` : route serveur `POST /api/admin/discord-commands` (`src/app/api/admin/discord-commands/route.ts`, `src/lib/discord-command-registration.ts`), avec son interface admin `/admin/discord-commands` (mêmes conditions, 404 éteint ; case « Je confirme » dans la page, plus de fenêtre de confirmation du navigateur), qui enregistre (`{"mode":"execute"}`, commande par commande), enregistre TOUT d’un coup (`{"mode":"bulk"}` : un seul PUT sur le serveur The Tower, refusé en 409 si le serveur porte des commandes hors manifeste, jamais global) ou vérifie (`{"mode":"check"}`) les 15 commandes de `scripts/discord-commands.json` dans The Tower avec le jeton du bot de l’environnement : le jeton ne sort jamais de Vercel et n’apparaît dans aucune réponse ni journal ; logique PARTAGÉE avec `scripts/register-tower-guild-commands.mjs` (`scripts/discord-command-registration.mjs`) ; jamais de PUT global ni de suppression ; quatre verrous cumulés : interrupteur (éteint ou secret absent = 404, même pour un admin, et jamais sur Preview), secret dédié en en-tête `x-registration-secret` (jamais `CRON_SECRET`), administrateur authentifié (`requireAdmin`), 5 appels par minute ; sans migration ; OFF par défaut, à éteindre après usage (docs/SOIREE_ACTIVATION.md § 9 sexies).
- `DISCORD_PROJECT_COMMAND_ENABLED` · `DISCORD_PROJECT_WRITE_ENABLED` : `/projet` (`discord-project-command.ts`), façade sur les équipes de `/equipe` (mêmes services `community-teams`, 2 à 8 places, capitaine `captainId ?? createdById`, réponse via `runTeam`) ; la lecture (`liste`, `voir`) exige le premier, `creer|rejoindre|quitter|recrutement|espace` exigent aussi le second ; OFF par défaut, sans migration ; aucune commande n’est enregistrée automatiquement (manifeste `scripts/discord-commands.json`).
- `LEGAL_PAGES_ENABLED` + `LEGAL_PUBLISHER` / `LEGAL_PUBLICATION_DIRECTOR` / `LEGAL_CONTACT_EMAIL` / `LEGAL_MIN_AGE` : pages publiques mentions légales, confidentialité et conditions (`src/app/{mentions-legales,confidentialite,conditions}`, `src/lib/legal-pages.ts`) et liens du pied de page (`LegalFooter` dans le layout) et de la page de connexion ; éteint = 404 et aucun lien ; aucune information d’éditeur inventée (variable vide = « À COMPLÉTER » visible) ; textes provisoires à faire relire par un juriste ; sans migration ; OFF par défaut (docs/SOIREE_ACTIVATION.md § 9 bis).
- `WEB_PUSH_ENABLED` + `WEB_PUSH_VAPID_SUBJECT` / `WEB_PUSH_VAPID_PUBLIC_KEY` / `WEB_PUSH_VAPID_PRIVATE_KEY` : Web Push uniquement après opt-in par appareil ; toutes les valeurs sont requises et le drapeau doit valoir `true`. Garder la clé privée dans l'environnement serveur, jamais dans le dépôt; migration `web_push_subscriptions`.
- `DISCORD_CONNECTIONS_SCOPE_ENABLED` : propose, dans `/profil/parametres`, un import FACULTATIF des comptes liés Discord (scope OAuth `connections`, demandé seulement après consentement explicite ; la connexion ordinaire reste `identify email guilds`) ; les valeurs (xbox, playstation, epicgames, battlenet, riotgames, steam) deviennent des suggestions préremplies et modifiables, jamais écrasées sans accord ; le jeton portant ce scope n'est ni journalisé ni conservé ; aucune garde de connexion (S0, `ADMIN_DISCORD_IDS`) modifiée ; OFF par défaut, migration `platform_identities_crossplay` (APRÈS #416)
- `GAME_PLATFORMS_ENABLED` : plateformes et crossplay déclarés sur la fiche jeu, `/bibliotheque/plateformes` (ajout rapide + populaires par plateforme), aucun défi solo/équipe impossible sur les plateformes déclarées du joueur (inconnu = jamais exclu) ; OFF par défaut, même migration. Indépendamment du flag, la photo d'écran TV avec code (mention « photo TV ») est une variante de preuve acceptée, vérifiée par les votants, jamais par IA
- `NOTIFICATION_CENTER_ENABLED` : page `/notifications` (centre dans l'app, filtre non lues, lecture individuelle) et opt-in explicite par jeu suivi (`GamePingOptIn`, notification in-app, jamais de MP ni de mention) ; règle produit appliquée partout : MP Discord seulement pour ce qui vise personnellement le joueur (invitation, candidature, son défi, contestation), jamais @everyone/@here (retiré dans `discord-rest.ts` même flag OFF), annonces publiques réservées aux moments marquants (`src/lib/notification-policy.ts`) ; **allumé, « Jouer maintenant » ne pré-coche plus aucun destinataire** (`NotifyRecipientsField defaultSelection="none"` : un clic envoyait 31 MP, audit du 21/11) ; OFF par défaut, migration `notification_center` (APRÈS #416)
- `SESSION_PREPARATION_ENABLED` : checklist de préparation individuelle sur les soirées planifiées (installation, mise à jour, micro et lobby) ; désactivée par défaut
- `TEAM_RIVALRIES_ENABLED` : rivalités entre équipes (page `/equipes/[id]/rivalites`, 404 éteint) — défi proposé par le capitaine d'une équipe, accepté ou refusé par le capitaine adverse (proposition valable 7 jours), résultat déclaré par un capitaine puis confirmé par l'autre (contestation = résultat rejeté, à redéclarer), bilan et historique sur la fiche d'équipe ; ET « Jouer maintenant » : bouton « Intéressé » à côté de « Rejoindre » et expiration des nouvelles sessions à 2 h au lieu de 3 h (les sessions existantes gardent leur échéance). In-app seulement, aucun Discord, ni XP ni étage ; migration `20261118130700_team_rivalries` ; OFF par défaut (docs/RIVALITES_EQUIPES.md).
- `PROJECT_ORGANIZER_ENABLED` : page `/projets` (404 éteint) : projets à organisateur distincts des équipes (participation illimitée), entrées validées une à une par l'organisateur, date de fin obligatoire, 90 jours au plus et renouvelable par l'organisateur (clôture automatique par `/api/cron/reminders`), fil public d'annonce + fil privé des participants validés dans le salon des soirées, archivage des fils 7 jours après la clôture (jamais de suppression). Aucune écriture Discord directe : événement ADMIN de synchronisation de projet (`project-space-queue.ts`) exécuté par l'executor (action `sync_project_space`) ; exige aussi `NOTIFICATION_EXECUTOR_ENABLED`, le jeton du bot et le salon des soirées ; ni XP ni étage ; migration `20261118130600_project_entries` ; OFF par défaut (docs/PROJETS_ORGANISATEUR.md).
- `SESSION_VISIBILITY_ENABLED` : soirées publique / sur candidature / privée (défaut PRIVATE = comportement actuel), coorganisateur unique, candidatures, liste d'attente par les places existantes (FIFO) et espace Discord temporaire (fil privé + vocal privé créés 30 min avant, supprimés une fois la soirée finie et le vocal vide). La visibilité n'élargit jamais l'accès au contenu (créateur/invités actifs) : les soirées publiques ou sur candidature figurent seulement dans « Soirées ouvertes ». Aucune écriture Discord directe : événement ADMIN de synchronisation d'espace de soirée (`session-space-queue.ts`) exécuté par l'executor (action `sync_session_space`) ; exige aussi `NOTIFICATION_EXECUTOR_ENABLED`, le jeton du bot et le salon des soirées ; balayage dans `/api/cron/reminders` ; migration `20261118130300_session_visibility_waitlist` ; OFF par défaut (docs/SOIREES_VISIBILITE.md).
- `SESSION_VIDEO_ENABLED` : clips MP4 privés dans la galerie des soirées ; OFF par défaut, limite commune de 4 Mo et 8 médias, exige aussi `SESSION_MEDIA_BLOB_TOKEN` et l’activation de la galerie par communauté ; durée et codecs non garantis
- `DISCORD_PHOTOS_CHANNEL_ID` (+ `DISCORD_BOT_GUILD_ID`) : lien « Ouvrir le salon » vers 📸・photos-soirées sur `/sessions/[id]` (décision Q6 du 23/11 : photos sur Discord, pas de galerie dans l’app) ; identifiant absent ou invalide = aucun lien ; sans migration (`src/lib/discord-photos-channel.ts`).
- `VOICE_PRESENCE_ENABLED` : intervalles vocaux associés à une soirée configurée ; OFF par défaut, exige guild/salons/session explicites et décision de consentement/rétention (format `YYYYMMDD-identifiant`) avant toute collecte, bornée à 12 h après `Session.date` ; durées lisibles par le créateur et les admins invités seulement ; la purge de rétention tourne même drapeau éteint dès que les tables vocales existent ; 4 migrations vocales (`20261105131000`, `20261105132000`, `20261105133000`, `20261105134000`) non appliquées en Production : elles s'appliquent avec les 2 migrations XP (`20261105130000`, `20261105135000`) par une même exécution explicite de `scripts/db-migrate.mjs`, et AVANT le déploiement du code (la page détail d'une soirée et l'annulation/clôture interrogent les tables vocales) ; base indisponible : 7 échecs de découverte tolérés (le 8e est fatal) avec backoff plafonné à 300 s, puis sortie 1 (procédure : `docs/LIVRAISON-VOCAL.md`)
Tous OFF par défaut : actifs uniquement si la valeur vaut exactement `true` (`MODE=execute` pour les cleanups ; sinon dry-run). Routes `/api/cron/*` fail-closed : 503 sans `CRON_SECRET`.
- `NOTIFICATION_EXECUTOR_ENABLED` : sans lui l'executor ne réclame ni n'envoie rien (`{enabled:false}`)
- `GAME_PREPARATION_TIME_ENABLED` : affiche et autorise la saisie d'une durée estimée (1–10 080 minutes) sourcée sur la fiche jeu ; OFF par défaut
- `FREE_GAME_FEED_ENABLED` : ajoute au catalogue de jeux gratuits les offres GamerPower filtrées pour Steam/Epic ; attribution affichée, les conditions et la région restent à vérifier sur la boutique ; OFF par défaut, exige aussi `freeGamesEnabled` pour la communauté
- `DISCORD_BOT_FREE_GAME_ANNOUNCE_ENABLED` : autorise l'ajout planifié des offres gratuites à l'outbox Discord ; OFF par défaut, exige aussi `FREE_GAME_FEED_ENABLED`, `COMMUNITY_CHANNELS_ENABLED`, `NOTIFICATION_EXECUTOR_ENABLED`, `freeGamesEnabled` et un salon communautaire dédié
- `PLAYER_CLASSIFIED_FORUM_RELAY_ENABLED` : relais des annonces de joueurs vers UN seul post du forum 🔎・recherche-de-joueurs (D3, 26/11/2026 ; `src/lib/player-classified-forum*.ts`), fermé à l'expiration (archivé et verrouillé), supprimé au retrait de l'annonce, à la suppression du compte et au masquage du profil ; ping du rôle du jeu en opt-in via `buildGameRolePing`, 3 par joueur et par jour de Paris, toutes communautés confondues ; profil masqué (`UserProfileVisibility` HIDDEN, flag de visibilité éteint ou non) jamais relayé, « 🟢 Dispo ce soir » jamais relayée ; aucune écriture Discord directe (événement ADMIN de relais défini dans `player-classified-forum.ts`, genre SYSTEM_ACTION) ; exige aussi `NOTIFICATION_EXECUTOR_ENABLED`, `DISCORD_BOT_TOKEN`, un serveur relié, le forum existant et la permission « Gérer les fils » (docs/PERMISSIONS_BOTS.md) ; migrations `20261126220000_player_classified_forum_relay` et `20261126221000_player_classified_forum_marks` ; valeur exacte `true`, OFF par défaut.
- `WHO_PLAYS_TONIGHT_ENABLED` : page `/ce-soir` « Qui joue ce soir ? » : un membre se déclare dispo en un clic pour 1 à 3 jeux (petites annonces `PlayerClassified` au préfixe « 🟢 Dispo ce soir », échéance 4 h du matin, remplacées à chaque déclaration) et voit joueurs dispo par jeu, parties « Jouer maintenant » en cours et ses soirées visibles de ce soir ; sans migration, exige aussi `playerClassifiedsEnabled` ; aucune notification ; OFF par défaut (404)
- `CALENDAR_SUBSCRIPTIONS_ENABLED` : abonnement iCal privé et révocable par serveur depuis `/calendrier`; migration `calendar_feed_tokens`, membre et communauté ACTIVE requis à chaque lecture; OFF par défaut
- `TOWER_SEASON_AWARDS_ENABLED` : à la clôture de saison, attribution AUTOMATIQUE (cron protégé `notification-executor`, après la clôture des défis) d’un titre et d’un cadre cosmétiques aux trois premiers du palmarès (`tower-season-podium.ts`, ex æquo compris), valables jusqu’à la fin de la saison suivante, une ligne par joueur et par saison (`TowerSeasonAward`, rejouable sans doublon, jamais retirée) ; retardée par une contestation ouverte sur la saison, 7 jours au plus après sa fin ; podium FIGÉ à la première attribution (classement `floors`/`difficultWins`/`reachedAt` gardé dans la ligne, aucun lauréat ajouté ensuite) ; garde de lancement : première saison récompensée S1 · 2026-2027, jamais S3 · 2026 ; badge de saison et Hall of Fame `/tower/hall-of-fame` à vie (404 éteint) ; aucun XP, aucun droit, aucune notification Discord (`announcedAt` réservé à l’annonce, PR suivante) ; affichée sur la fiche d’un pote, sur son propre `/profil` et dans `/profil/personnalisation` ; remplace la remise manuelle de `docs/TOWER_S1_REWARDS_MANUAL.md` (conservée comme repli) ; exige aussi `TOWER_CHALLENGES_ENABLED` ; OFF par défaut, migrations `tower_season_awards` puis `20261129100000_tower_season_award_snapshot`.
- `TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED` + `TOWER_SEASON_AWARDS_APPROVER_DISCORD_ID` / `TOWER_DISCORD_HALL_OF_FAME_CHANNEL_ID` / `TOWER_SEASON_CHAMPION_ROLE_ID` : annonce du podium de saison (C050, PR 2). Quand un podium est attribué et que `announcedAt` est nul, UN MP part à l’approbateur (Maxime) par la file, avec « Approuver » / « Refuser » (`gn:hof:*`, seul l’approbateur décide, décision au journal `tower.season_announce_approve|refuse`) ; sans réponse ou refus, rien n’est publié. Approbation seulement : `announcedAt` posé une fois, annonce dans ⭐・hall-of-fame par la file (lauréats mentionnés, aucun MP aux lauréats, vérification du salon) et rôle « Champion de saison » donné aux champions (rang 1, ex æquo compris) ; rôle créé À LA MAIN, sans permission, jamais créé à l’exécution (refus s’il est sensible), retiré à l’expiration du titre sauf autre titre de champion valable ; alerte staff (alerte de capacité des rôles du tableau de bord) dès 200 rôles. Exige aussi `TOWER_SEASON_AWARDS_ENABLED`, `TOWER_CHALLENGES_ENABLED`, `NOTIFICATION_EXECUTOR_ENABLED` et le bot ; sans migration (colonne `announcedAt` de `20261129100000_tower_season_award_snapshot`) ; OFF par défaut.
- `TOWER_CHALLENGE_PROPOSALS_ENABLED` : propositions de défis solo par les joueurs Ranker et High Ranker (≥ 30 étages gagnés) sur `/tower/propositions`, validées par les OWNER/ADMIN sur `/admin/tower-propositions` avant d’entrer au catalogue (PENDING/APPROVED/REJECTED) ; barème 1-3, titre ≤ 120, consigne ≤ 1500 (parseur de `/tower-admin ajouter`), 2 propositions par 24 h et 5 en attente par joueur, aucune IA ; droit du premier (C050) : le ou les champions (rang 1, ex æquo compris) d’une saison proposent UN défi pendant la saison suivante (titre valable), hors quotas et sans condition de grade, toujours validé par le staff, journalisé `tower.champion_proposal` (cible = la distinction, une fois par titre), exige aussi `TOWER_SEASON_AWARDS_ENABLED` ; exige aussi `TOWER_CHALLENGES_ENABLED` ; aucune notification ; OFF par défaut, migration `tower_rank_challenge_proposals`.
- `TOWER_CHALLENGE_REPLACEMENT_ENABLED` : un joueur remplace une fois son défi solo en cours (à réaliser, non expiré) quand la définition exige un jeu absent de sa bibliothèque (`UserGame.owned`) ; défi équivalent du catalogue (même nombre d’étages), quota et échéance inchangés, journal `TowerChallengeReplacement` ; bouton sur `/tower` ; jeu exigé déclaré par `/tower-admin ajouter … jeu:<appid Steam>` (30/11/2026, docs/ACTIVATION_TOUR.md « Commandes du catalogue ») ; exige aussi `TOWER_CHALLENGES_ENABLED` ; aucune notification ; OFF par défaut, migration `tower_challenge_replacement`.
- `TOWER_IRREGULAR_GRANTS_ENABLED` : grade Irregular (prestige, aucun droit de modération, aucun rôle Discord) attribué ou retiré à la main par les OWNER/ADMIN de la communauté sur `/admin/tower-irregular`, journalisé ; synchronisé AUSSI depuis le rôle Discord « Irregular » (C008) par `booster-sync` ET, pour le membre seul, à sa connexion et au chargement de `/tower/palmares` (`syncMemberIrregularNow`, `after()`, 1 fois / 5 min, mêmes interrupteurs dont `DISCORD_BOOSTERS_ENABLED`) (`tower-irregular-discord-sync.ts`, `TOWER_IRREGULAR_DISCORD_ROLE_ID` sinon nom exact ; ligne `grantedById` NULL = source Discord, retirée quand le rôle disparaît ; le manuel n'est jamais retiré ; aucune écriture Discord) ; lu par `getTowerPersonalProgress` (un grade gagné l’emporte) ; exige aussi `TOWER_CHALLENGES_ENABLED` ; aucune notification ; OFF par défaut, migration `tower_irregular_grants`.
- `TOWER_CHALLENGES_ENABLED` : active les parcours de défis uniquement avec le drapeau communautaire `towerChallengesEnabled`, membre actif et migration dédiée ; OFF par défaut. La clôture automatique réutilise le cron protégé `notification-executor`, dont la cadence reste externe. Activation en une soirée : docs/ACTIVATION_TOUR.md.
- `TOWER_DISCORD_ANNOUNCE_ENABLED` : verrou supplémentaire des annonces de preuve avec consentement et des réussites vers les salons configurés ; réutilise `NOTIFICATION_EXECUTOR_ENABLED` et la file existante. OFF par défaut.
- `TOWER_STEAM_AUTOVALIDATE_ENABLED` : validation automatique des défis solo « mesurables Steam » (temps de jeu ou succès depuis l’attribution) par `/api/cron/tower-steam-autovalidate` (protégé `CRON_SECRET`, 202 + `after()`, aucun cron créé) ; exige `TOWER_CHALLENGES_ENABLED`, `TOWER_DISCORD_ANNOUNCE_ENABLED`, `NOTIFICATION_EXECUTOR_ENABLED`, `STEAM_API_KEY` et le salon des preuves ; profil Steam privé = repli sur la preuve et le vote ; bouton « Signaler un doute » (membre actif depuis 3 jours) = vote communautaire ; MP au joueur à la validation via la file ; aucune IA ; migration `tower_challenge_measure` ; OFF par défaut (docs/TOWER_STEAM_AUTOVALIDATE.md).
- `TOWER_DISCORD_VOTES_ENABLED` : votes de preuves Tower par boutons ✅/❌ : message public mis à jour via la file (compteur de votants, boutons retirés au résultat) + un fil de discussion par preuve ; votants = membre actif depuis au moins 3 jours (Membership), vote modifiable jusqu’à l’échéance ; exige `TOWER_DISCORD_ANNOUNCE_ENABLED`, `NOTIFICATION_EXECUTOR_ENABLED` et le salon des preuves ; sans migration ; OFF par défaut (docs/TOWER_VOTES_DISCORD.md).
- `TEAM_CAPTAIN_HANDOVER_ENABLED` + `TEAM_CAPTAIN_HANDOVER_MODE` : maintenance des capitaines inactifs 14 jours (successeur : recruteur actif, sinon membre actif le plus ancien ; chaque passation journalisée `team.captain_handover` dans sa transaction) ; OFF par défaut et simulation tant que `MODE` n’est pas exactement `execute`. La route dédiée reste protégée par `CRON_SECRET` et refusée sur Preview.
- `TOWER_DISCORD_COMMANDS_CHANNEL_ID` (optionnel) : second salon autorisé pour les commandes /tower et leurs boutons (#🤖・commandes-bot), en plus de `TOWER_DISCORD_CHANNEL_ID` (#⚡・épreuves) ; absent ou invalide = épreuves seulement ; les preuves (lien de message) restent vérifiées contre le salon des épreuves et la réponse « mauvais salon » cite les salons autorisés (`towerAllowedChannelIds`, `discord-tower-challenges.ts`).
- `TOWER_DISCORD_GUILD_ID` / `TOWER_DISCORD_CHANNEL_ID` / `TOWER_DISCORD_GENERAL_CHANNEL_ID` : identifiants de serveur, défis et annonces. Ne pas publier de valeurs de serveur dans `.env.example`.
- `SESSION_SERIES_CANCEL_ENABLED` : associe les nouvelles séries récurrentes et permet à leur créateur d’annuler les occurrences futures en vote/planifiées après confirmation; migration `recurring_session_cancellation`, anciennes séries indépendantes; OFF par défaut
- `DISCORD_BOT_SESSION_ANNOUNCE_ENABLED` · `DISCORD_BOT_TOURNAMENT_ANNOUNCE_ENABLED` : annonces soirées / tournois via le bot ; exigent aussi `DISCORD_BOT_GUILD_ID` et le salon (`…_SESSION_CHANNEL_ID` / `…_TOURNAMENT_CHANNEL_ID`)
- `DISCORD_BOT_INSTANT_SESSION_INVITE_ENABLED` : invitation « Jouer maintenant » par MP (aucun salon requis)
- `COMMUNITY_AUTO_CREATE_ENABLED` : création automatique de communautés PENDING (webhook d'événements Discord « application autorisée » + cron `community-guild-sync`) ; exige `DISCORD_APP_PUBLIC_KEY` (signature Ed25519 du webhook)
- `COMMUNITY_SETUP_COMMAND_ENABLED` : commande Discord `/gamenight setup` (permission « Gérer le serveur », endpoint `/api/discord/interactions`) qui active la communauté de son serveur sans validation manuelle ; exige `DISCORD_APP_PUBLIC_KEY` ; le PING de l'endpoint est acquitté même éteint
- `COMMUNITY_CHANNELS_ENABLED` : salons d'annonce par communauté (`CommunityChannelConfig`) pour soirées et tournois ; éteint = variables `DISCORD_BOT_*` seules, allumé = repli sur elles uniquement pour la communauté `default`
- `COMMUNITY_ISOLATION_ENABLED` active les filtres communautaires étendus ; la garde d’accès Membership aux données collectives de default reste appliquée même flag OFF après la correction #309. Suivre docs/COMMUNITY_ROLLOUT.md et docs/SECURITE_CLAUDE.md avant activation.
- `COMMUNITY_PICKER_ENABLED` : sélecteur de serveur `/serveurs` (0 serveur = message, 1 = redirection, plusieurs = choix) et porte sur accueil, `/sessions`, `/tournois`, `/classement` ; `User.activeCommunityId` est une préférence revalidée contre les Membership ACTIFS, jamais une autorisation ; exige la migration `add_user_active_community`
- `COMMUNITY_ADMIN_ENABLED` : onglet « Communautés » de `/admin` (admins) : activer une communauté PENDING et choisir ses salons SESSION / TOURNAMENT, vérifiés auprès de Discord ; sans migration ; les salons ne servent qu'avec `COMMUNITY_CHANNELS_ENABLED`
- `DISCORD_DM_SESSION_ENABLED` · `DISCORD_DM_TOURNAMENT_ENABLED` · `DISCORD_DM_ROULETTE_ENABLED` : création de nouveaux MP (les MP déjà en file sont traités) ; les MP de soirée exigent aussi le chemin bot soirées
- `DISCORD_BOOSTERS_ENABLED` : soutiens Nitro, cosmétique + 10 % d’XP (décision du 30/11/2026 : `applyBoosterXpBonus` dans `awardXp`, arrondi demi vers le haut, lu dans `BoosterSupport` au moment du gain, jamais rétroactif ; jamais d’étages Tower, de vote ni de classement modifiés autrement que par cette XP) : `GET /api/cron/booster-sync` (CRON_SECRET fail-closed, 202 + after(), aucun cron créé) lit `premium_since` en REST sans gateway, par lots rotatifs de 100 membres actifs, dans `BoosterSupport` ; chaque changement est enfilé (événement ADMIN BOOSTER_SUPPORT_SYNC, action `sync_booster_support`, `booster-support.ts` / `booster-support-runner.ts`) : rôle « Soutien de la Tour » sans permission attribué puis retiré automatiquement à la fin du boost, création unique du rôle et de deux salons (écrit + vocal) visibles du seul rôle (`BoosterSupportSpace`, jamais de suppression, salon homonyme public refusé) ; badge et halo sur `/profil` et `/potes/[id]`, exclusifs de personnalisation tant que le boost dure, page `/soutiens` (Mur des soutiens, seuls les profils HIDDEN exclus) ; exige aussi `NOTIFICATION_EXECUTOR_ENABLED` et le bot pour les écritures ; migration `20261118131200_booster_support` ; OFF par défaut (docs/BOOSTERS_NITRO.md)
- `DISCORD_REPORT_COMMAND_ENABLED` : commande contextuelle « Signaler » (clic droit sur un message, type 3, manifeste `scripts/discord-commands.json`, rien enregistré) : un membre actif signale un message → `ModerationReport` (journal, extrait de 500 caractères, 5/heure/membre, un signalement par message et par membre) + ticket privé dans le salon staff `DISCORD_REPORT_STAFF_CHANNEL_ID` par la file (événement ADMIN MODERATION_REPORT, `discord-report-command.ts`, action `send_channel_message`, aucune mention) ; AUCUNE sanction automatique ; exige aussi `NOTIFICATION_EXECUTOR_ENABLED` et le bot pour le ticket (sinon signalement seulement enregistré) ; migration `20261118131100_moderation_reports` ; OFF par défaut
- `DISCORD_ROLE_AUTOCREATE_ENABLED` : `/role` crée le rôle de jeu absent PAR LA FILE (jamais en direct) : demande `DiscordRoleRequest` (PENDING) + événement ADMIN ROLE_AUTOCREATE exécuté par l’executor (action `create_game_role`, `discord-role-autocreate.ts`) ; rôle SANS permission, attribué au demandeur ; 1 création par joueur et par semaine, nom normalisé unique par serveur, plafond `DISCORD_ROLE_MAX_GUILD_ROLES` (défaut 200, max 250), refus et alerte staff (événement ADMIN ROLE_CAPACITY_ALERT) dès 80 % de 250 rôles ; exige aussi `DISCORD_ROLE_COMMAND_ENABLED`, `NOTIFICATION_EXECUTOR_ENABLED` et le bot ; migration `20261118130500_discord_role_requests` ; activation seulement après suppression des 134 rôles Étage (docs/DISCORD_ROLE_AUTOCREATE.md) ; OFF par défaut
- `ADMIN_DASHBOARD_V2_ENABLED` : tableau de bord staff `/admin/tableau-de-bord` (lecture seule, ADMIN seulement via `requireAdmin`, éteint = 404, sans migration, aucune écriture base ni Discord) : candidatures d’équipe PENDING, opérations Discord échouées (NotificationDelivery FAILED), espaces d’équipe archivés à nettoyer à la main, contestations Tower ouvertes, rôles et salons de chaque serveur contre les limites Discord 250 / 500 (alerte à 80 %, GET Discord en lecture seule) ; OFF par défaut (docs/ADMIN_TABLEAU_BORD.md)
- `DISCORD_ROLE_COMMAND_ENABLED` · `DISCORD_ROLE_SELF_CREATION_ENABLED` · `DISCORD_PROFILE_COMMAND_ENABLED` · `DISCORD_BOOSTER_ENABLED` : commandes Discord `/role`, `/profil` et `/boost` (déclaration séparée) ; `…_ROLE_SELF_CREATION` ouvre la création directe d'un rôle de jeu absent (fermée tant que la valeur n'est pas exactement `true` : absent, vide ou autre = fermée ; `DISCORD_ROLE_AUTOCREATE_ENABLED` l'ouvre aussi, par la file), jamais la modification du rôle d'un autre ; aucune réponse publique, OFF par défaut
- `DISCORD_PROFILE_VISUALS_ENABLED` : rendu visuel enrichi de `/profil` (bannière HTTPS validée, couleur, tags, titre, styles et vitrine équipés) en plus du texte habituel ; ouvre seulement une LECTURE privée, dans la réponse éphémère de l'auteur (aucun rôle, aucune écriture, aucun MP, jamais de réponse publique) ; exige `DISCORD_PROFILE_COMMAND_ENABLED`, sans migration ; OFF par défaut
- `BANNER_ANIMATION_LEVEL_ENABLED` : l'animation d'une bannière importée (GIF, WebP ou PNG animé) ne se voit qu'à partir du niveau 5 (`src/lib/banner-animation.ts`) ; avant, première image fixe servie par `GET /api/profile-banner/[userId]` sur `/profil`, `/potes` et dans l'embed Discord de `/profil` (lien signé de 10 minutes). Le fichier et l'adresse enregistrée ne sont jamais modifiés. Valeur exacte `true`, ÉTEINT par défaut : éteint = affichage identique à avant et route en 404 (avec `V6_ENABLED`, elle sert seulement au membre connecté sa propre bannière figée, pour « réduire les animations »). Utilise les variables déjà en place `AUTH_SECRET` (sans elle : dégradé) et `AUTH_URL` en HTTPS (sans elle : pas d'image dans l'embed). Sans migration, sans dépendance, sans cron. Détail et limites : docs/PROFIL_PERSONNALISATION.md. Valeur Production : non relevée. Allumage dans Vercel par ChatGPT, jamais par un agent.
- `DISCORD_GAME_VOTE_ACTIVITY_ENABLED` : Activity Discord « vote de jeu » (C099, `/discord/activity`) : vote coopératif limité à l'instance d'Activity courante, un vote modifiable par personne et par instance, comptes expirés après 24 h, réservé aux membres ACTIFS d'une communauté dont le compte Discord est déjà lié ; ouvre l'écran de l'Activity et ses routes `POST /api/discord/activity/auth` (l'écran affiche en tête la soirée du jour — titre, heure, jeu retenu, joueurs inscrits — avant la liste des jeux à voter ; aucun écran ni aucune donnée d'une autre communauté quand il est éteint) (échange OAuth code → jeton, origine strictement vérifiée) et `GET`/`POST /api/discord/activity/votes` (jeton Discord vérifié, aucune écriture hors instance) ; exige `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_ACTIVITY_REDIRECT_URI` et `NEXT_PUBLIC_DISCORD_ACTIVITY_CLIENT_ID` ; migration `20261130140000_discord_activity_game_votes` ; OFF par défaut (404 et écran « désactivée »).
- `DISCORD_THREAD_CLEANUP_ENABLED` + `DISCORD_THREAD_CLEANUP_MODE` : archivage/suppression des fils (dry-run sauf `execute`)
- `DISCORD_THREAD_CLOSE_ON_END_ENABLED` : archive le fil dès la fin (au lieu du cron suivant) ; exige aussi le nettoyage ci-dessus en `execute`
- `RETENTION_CLEANUP_ENABLED` + `RETENTION_CLEANUP_MODE` : purge de rétention (dry-run sauf `execute`)
- `STEAM_NOW_PLAYING_ENABLED` : indicateur « En jeu » sur `/potes` (SEULS les joueurs qui partagent leur activité, réglage `User.steamPlayXpEnabled`) (un appel `GetPlayerSummaries` groupé dans `steam-library-sync`) ; exige la migration `steam_now_playing`
- `STEAM_PLAY_XP_ENABLED` : XP gagnée en jouant sur Steam (R01, E05). Exactement `true`, ÉTEINT par défaut : éteint = aucun appel Steam en plus, aucune écriture, aucun gain ; le réglage de `/profil/parametres` (« Partager mon activité Steam ») reste actif pour tout le reste, mais ne rapporte pas d'XP. Réglage de confidentialité Steam UNIQUE (`User.steamPlayXpEnabled`, éteint par défaut, `src/lib/steam-privacy.ts`, aucune migration) : il couvre aussi « En jeu maintenant », la synchronisation d'activité, la validation automatique des défis Tower et les passages périodiques `steam-library-sync` / `steam-library-full-sync` ; un joueur qui ne partage pas n'est ni lu ni affiché (ni « en jeu », ni dernière activité) ; les actions qu'il déclenche lui-même (liaison, « Réimporter ma bibliothèque Steam », import Family) restent possibles.  Allumé : chaque passage de `steam-library-sync` (cadence déclarée par Maxime : environ 15 min avec une pause nocturne vers 2 h-8 h, À CONFIRMER par ChatGPT ; aucun nouveau cron) lit le jeu en cours des SEULS joueurs qui ont activé l'option (réglage de compte `User.steamPlayXpEnabled`, éteint par défaut) ET dont les détails de jeu Steam sont publics ; l'appel `GetPlayerSummaries` est partagé avec `STEAM_NOW_PLAYING_ENABLED` (jamais doublé). Barème par jour civil Europe/Paris, tous jeux confondus : 20 XP × 3 premières heures, 10 XP × 3 suivantes, 0 au-delà (90 XP/jour, constantes `XP_STEAM_*` de `src/lib/steam-play-xp-rules.ts`) ; échantillon crédité min(écart, 20 min) seulement si l'écart est d'au plus 35 min, sinon 0 et continuité remise à zéro (nuit, panne) ; au plus 4 h pour une session continue sur le même jeu ; temps payable borné par le delta `playtime_forever` du jeu (rien n'est payé si Steam n'a rien enregistré, `playtime_forever` étant mis à jour surtout à la fermeture du jeu : une heure peut être payée après la partie). Règlement par `awardXp` (motif « STEAM_PLAY », `sourceId` `<jour>:h<k>`, sans bonus de streak ; filet 6 gains / 24 h glissantes), communautés créditées : CHAQUE communauté ACTIVE dont le joueur est membre ACTIF, chacune avec son compteur, son plafond par jour et ses parties (missions et booster du jour compris). Partie détectée (R02, même interrupteur, aucune migration) : au même passage, 2 joueurs ou plus (option activée, profil public, membres ACTIFS de la même communauté) en train de jouer au MÊME jeu (même appid, observation d'au plus 15 min) forment une partie ; chacun reçoit 10 XP (constantes de `steam-play-xp-rules.ts`, valeur proposée à valider par Maxime) UNE fois par jeu et par jour Paris, au plus 2 parties par joueur et par jour, `awardXp` motif « STEAM_PLAY », `sourceId` `party:<jour>:<appid>` sans bonus de streak ; la partie EST la ligne de ledger (aucune table, aucune soirée, aucune annonce Discord) ; s'ajoute à l'XP de jeu ; le filet glissant de `awardXp` passe à 8 gains STEAM_PLAY / 24 h (6 heures + 2 parties). Aucun joueur qui ne partage pas son activité n'est compté ni déduit. Limites : un jeu ouvert en AFK reste indétectable (au pire 4 h comptées d'affilée) ; un jeu lancé puis fermé entre deux passages (moins de 15 min) peut ne jamais être vu. Dépendances : `STEAM_API_KEY`, migration `20261220000000_steam_play_xp` (valeur d'enum `XpReason.STEAM_PLAY`, colonne `User.steamPlayXpEnabled`, table `SteamPlayDay` purgée à 30 jours par `monthly-tasks`). Retour arrière : éteindre la variable ; `prisma/rollbacks/20261220000000_steam_play_xp.sql` (la valeur d'enum n'est pas retirable). Le gain n'est jamais allumé par un agent.
- `TCG_ENABLED` : jeu de cartes GameNight, moteur économique T04 ; écrans `/cartes`. Exactement `true`, ÉTEINT par défaut (valeur relevée en Production : éteint) : éteint = aucun booster octroyé, acheté ni ouvert, aucune écriture, et les branchements aux événements existants (soirée validée, présence confirmée, synchronisation Steam) ne font rien. Allumé : 1 booster gratuit par jour joué (présence confirmée à une soirée, ou temps Steam compté avec le réglage `steamPlayXpEnabled` allumé), +1 par soirée validée, achat de boosters avec le solde d'XP, ouverture. Dépendances : la migration `20261220020000_tcg_cartes_boosters` appliquée ; aucune carte active en base = ouverture refusée sans débit (aucune carte n'est livrée avec le code) ; aucun cron.
- `TCG_USAGES_ENABLED` : usages des cartes, T06 ; écran `/cartes/atelier`. Exactement `true`, ÉTEINT par défaut (vide ou absent = éteint) : un service T06 n'est actif que si `TCG_ENABLED` ET `TCG_USAGES_ENABLED` sont allumés (`isTcgUsagesActive`, `src/lib/tcg/config.ts`) ; éteint, il renvoie un résultat vide explicite (`state: "disabled"`) et n'écrit rien. Cette variable est l'UNIQUE interrupteur des trois PR de T06 : PR 1 album en lecture seule (`getAlbum`, `getAlbumSummary`, `src/lib/tcg/album-service.ts`), PR 2 avatar / vitrine du profil (`setAvatarCard`, `clearAvatarCard`, `setShowcase`, `getProfileCards`, `src/lib/tcg/profile-service.ts`), PR 3 boost d'XP temporaire. Dépendances : `TCG_ENABLED` ; migrations : AUCUNE dans la PR 1 (PR 2 : migration additive `20261220110000_tcg_profil`, deux colonnes de `ProfileCustomization`) ; la PR 3 (boost d'XP par doublon, `consumeCardForXpBoost`, `src/lib/tcg/xp-boost-service.ts`, crochet dans `awardXp`) porte UNE migration additive, `20261220120000_tcg_boost_xp` (table `CardXpBoost`, appliquée après fusion par Maxime) ; paramètres du boost (+5 % 1 h, +10 % 3 h, +15 % 12 h, +25 % 24 h, plafond +25 %, 2 par jour) : `src/lib/tcg/config.ts`, proposés, à valider ; aucun cron. Allumage par ChatGPT ou Maxime dans Vercel, jamais par un agent.
- `SHOP_ROTATION_ENABLED` : boutique tournante, V03 ; écran sur `/profil/boutique`, aucun cron. Exactement `true`, ÉTEINT par défaut (vide ou absent = éteint ; valeur en Production : éteint) : éteint, `getShopRotation` (`src/lib/shop/rotation-service.ts`) renvoie `{ enabled: false }` sans lecture ni écriture (helper unique `isShopRotationEnabled`, `src/lib/shop/config.ts`). Allumé : la première lecture de la semaine (lundi 00:00 → dimanche 23:59:59, Europe/Paris) publie ses offres dans `ShopOffer` (5 cosmétiques, 1 booster, 1 carte Légendaire, ou la semaine saisie à la main dans `src/lib/shop/rotation-catalogue.ts`), figées jusqu'au lundi ; l'aperçu de la suivante est calculé, jamais écrit ([BOUTIQUE_ROTATION.md](BOUTIQUE_ROTATION.md)). Dépendances : booster et carte masqués et non vendus si `TCG_ENABLED` est éteint, cosmétiques de profil masqués et non vendus si `PROFILE_CUSTOMIZATION_ENABLED` est éteint (sans remplacement) ; migration additive `20261222100000_shop_offer` (table `ShopOffer`, rollback `prisma/rollbacks/20261222100000_shop_offer.sql`), appliquée après fusion avec revue explicite ; aucun cron. Les PR B (achat, inventaire), C (équipement) et E (achat du booster et de la carte, qui exige aussi `20261222130000_card_grant_ledger`) et F (3 boosters par semaine, `20261222140000_shop_purchase_quantity`, sans laquelle tout achat échoue) réutilisent ce même interrupteur. Allumage par ChatGPT ou Maxime dans Vercel, jamais par un agent.
- `SEASON_PASS_ENABLED` : pass de saison gratuit, S01 ; écran `/pass` (V6). Exactement `true`, ÉTEINT par défaut (vide ou absent = éteint) : éteint, ni lecture, ni écriture, ni attribution. Allumé : le cron `notification-executor` note que le pass est ouvert pour la saison en cours, puis, une heure après sa fin, donne les paliers atteints et non récupérés, sans message Discord. **À allumer avant la fin de la saison** : une saison finie avant l'allumage ne distribue rien ; les points déjà gagnés depuis son début comptent. Dépendances : `NOTIFICATION_EXECUTOR_ENABLED` pour l'attribution de fin de saison ; `MISSIONS_ENABLED` pour les points de missions (rien n'est rattrapé pour les jours où il était éteint) ; `TCG_ENABLED` pour les boosters et les fragments (bloqués sinon, donnés à son allumage). Les 3 cosmétiques (paliers 10, 20 et 30) restent bloqués tant qu'ils ne sont pas validés. Migration additive `20261223120000_season_pass`. Retour arrière = supprimer la variable et redéployer. Détail : `docs/PASS_SAISON.md`.
- `IDEA_BOX_ENABLED` : boîte à idées, V02 ; écran `/idees` (V6, #1034). Exactement `true`, ÉTEINT par défaut (vide ou absent = éteint) : éteint, aucune lecture ni écriture. Sans la V6, rien de visible ne change. Règles : 3 idées par personne et par jour, un soutien par personne et par idée, états et masquage réservés aux admins, une notification dans l'app à l'auteur par changement d'état (ni Discord, ni push), chaque serveur ne voit que ses propres idées. Aucune dépendance à un autre interrupteur. Migration additive `20261223130000_idea_box`. Retour arrière = supprimer la variable et redéployer ; les idées restent en base. Détail : `docs/BOITE_A_IDEES.md`.
- `NEW_DESIGN_ENABLED` : nouveau design V5.2. Exactement `true`, ÉTEINT par défaut (vide ou absent = éteint ; valeur en Production : éteint). Éteint : aucune classe, aucun style ni aucun cookie, `/apparence` affiche « page introuvable », le site est identique. Allumé : la classe `gn-v5` est posée sur `<html>` (`src/app/v5.css`), le mode et la couleur viennent du cookie `gn_apparence` (`src/lib/appearance.ts`), la barre latérale et « Plus » gagnent Boutique et Apparence. Les couleurs de saison ne sont plus imposées, elles sont proposées dans `/apparence` pendant leur période. Aucune écriture en base, aucune migration ; retour arrière = supprimer la variable et redéployer. Les liens Cartes et Missions suivent seulement `TCG_ENABLED` et `MISSIONS_ENABLED`, même si ce design est éteint.
- `V6_ENABLED` contrôle le cadre et les écrans V6. La V6 reprend les couleurs de la V5.2 et reste éteinte par défaut. Les deux variables `V6_ENABLED` et `NEW_DESIGN_ENABLED` doivent valoir exactement `true`. Si l’une est absente, vide ou vaut autre chose, la V6 reste éteinte. Voir `isV6Enabled` dans `src/lib/v6.ts`.
- `MISSIONS_ENABLED` : missions GameNight (R08) ; écran `/missions`, aucun cron. Exactement `true`, ÉTEINT par défaut (valeur relevée en Production : éteint) : éteint = aucune progression écrite et aucune mission générée par les évènements (les branchements ne font rien). Allumé : chaque évènement NOUVEAU et déjà acté fait avancer les missions actives du jour et de la semaine du joueur, générées à la volée si besoin : minutes Steam comptées et partie détectée (réglage `steamPlayXpEnabled` allumé seulement), soirée validée, booster ouvert, cartes recyclées, carte fabriquée, échange (les deux participants), premier vote sur un jeu de la wishlist, jeu proposé à la wishlist. Le coffre du jour (+1 booster T04) exige aussi `TCG_ENABLED` ; une panne des missions est journalisée et ne fait jamais échouer l'évènement hôte. Dépendances : migrations `20261220030000_missions_modele` et `20261220040000_missions_coffre` appliquées une à une (PR #963, #967, #971 puis PR 4/4, sans migration) ; aucun cron ; détail : [MISSIONS_MOTEUR.md](MISSIONS_MOTEUR.md).
- `PAGE_TITLES_ENABLED` : titres d'onglet par page (gabarit `%s · GameNight`) ; éteint = titre global seul
- `GUIDE_V2_ENABLED` : sections « Jouer maintenant » et « Tournois » dans `/guide`
- `LAUNCH_TEXTS_ENABLED` : textes d'ouverture (audit V3-02, V3-12, V3-18), sans migration, OFF par défaut (éteint = rendu identique) : page de connexion (`LoginLanding`, donc aussi `/bienvenue`, `/disponibilites`, `/jouer-maintenant/[id]`) avec la phrase « L’accès est réservé aux membres du serveur Discord The Tower » et, si `DISCORD_INVITE_URL` est valide (helper `discordInviteUrl`), un lien « Rejoindre le serveur » ; phrase décidée le 18/11 sur les étages (niveau, niveau d’XP et rang XP conservés, étages Tower repartis de zéro) affichée sur `/tower` et `/ascension` ; `/sessions/[id]` ne rend plus la présence vocale quand `VOICE_PRESENCE_ENABLED` est éteint ni la galerie sans stockage configuré (sauf pour qui gère le contenu, avec « Les photos ne sont pas encore disponibles. » au lieu du message Blob) (`src/lib/launch-texts.ts`).
- `NAV_TOWER_ENABLED` : lien « The Tower » (`/tower`) dans la barre latérale (groupe « La communauté ») et le menu mobile (tiroir) ; la barre basse mobile reste à six onglets (sept ne tiennent pas à 320 px) ; sans migration, OFF par défaut (éteint = navigation identique) (`src/lib/launch-texts.ts`, `Header` → `Sidebar`).
- `TOURNAMENT_SCORES_ENABLED` : saisie facultative des scores de match (bracket seulement, ni annonces ni MP) ; exige la migration `tournament_match_scores`
- `VOTE_VETO_ENABLED` : veto au vote de jeu (1 par personne et par soirée, remplaçable ; un jeu vetoé n'est ni retenu ni tiré ; veto refusé s'il ne reste aucun jeu candidat ; roulette asynchrone : 1 veto par participant tant que la soirée est à venir, relance sans les jeux vetoés, annonce éditée) ; exige les migrations `add_session_veto` et `add_roulette_veto`
- `ROULETTE_PLAYER_FILTER_ENABLED` : roulette (asynchrone et instantanée) : ne tire que les jeux qui acceptent le nombre de joueurs inscrits, repli sur toutes les entrées si aucune ne convient ; allume aussi « Relancer » sans doublon et « Recommencer » de la roulette instantanée ; sans migration
- `MIGRATION_GATE_ENFORCE` : garde de build Production (`scripts/assert-migrations-applied.mjs`) ; exactement `true` = le build échoue si une migration du commit n'est pas appliquée (l'ancien déploiement reste servi), sinon mode rapport non bloquant ; lecture via `MIGRATION_GATE_DATABASE_URL` (rôle SELECT seul, recommandé) sinon `DATABASE_URL` ; à définir dans Vercel Production seulement, après lecture du rapport (docs/MIGRATIONS.md)
- `TOWER_DISCORD_PREFLIGHT_ENABLED` : `GET /api/admin/tower-preflight` (admins) : inventaire en lecture seule des salons du serveur `DISCORD_BOT_GUILD_ID` ; éteint = 404, jamais d’écriture Discord
- `POTE_FAVORITES_ENABLED` : favoris personnels de Potes (`src/lib/pote-favorites.ts`, `pote-favorites-rules.ts`, actions `src/app/potes/favorites-actions.ts`, panneau « Mes favoris » de `/potes`) : un membre en épingle d'autres (200 au plus, du plus récent au plus ancien) pour les retrouver vite dans SA liste ; un favori n'envoie aucune demande d'ami, ne prévient personne et ne débloque ni profil masqué, ni fiche complète, ni soirée privée ; mêmes gardes que les amis (membre ACTIF de la communauté active du propriétaire, profil non masqué) et un favori devenu invisible est ignoré à la lecture ; la recherche de joueurs (`pote-directory.ts`) est paginée par 50. Valeur exacte `true`, ÉTEINT par défaut : éteint = aucune ligne `PoteFavorite` lue ni écrite, listes vides, actions refusées, `/potes` inchangé. Table `PoteFavorite`, migration `20261202090000_potes_favoris` (à appliquer AVANT d'allumer). Valeur Production : `true`, posée lors de la recette A37 du 14/12/2026 (docs/ETAT_VERT.md, #894). Allumage dans Vercel par ChatGPT, jamais par un agent.
- `POTE_AFFINITY_ENABLED` : affinité entre potes (R09, première étape, `src/lib/pote-affinity.ts`, carte `PoteAffinityCard` dans `src/app/potes/[id]/layout.tsx`) : pourcentage de jeux possédés en commun (jeux communs ÷ union des deux bibliothèques, arrondi, `UserGame.owned = true`) et liste triée des jeux communs, lus UNIQUEMENT après le contrôle d'accès à la fiche (`canViewPote` / `getPoteAccess`), donc jamais pour un profil masqué. Pas de carte d'amitié ni de cosmétique duo (reste à faire, cahier R09). Valeur exacte `true`, ÉTEINT par défaut : éteint = aucune lecture des bibliothèques, aucune carte ; sans migration, aucune notification. Valeur Production : non relevée. Allumage dans Vercel par ChatGPT, jamais par un agent.
- `TOWER_VOTE_EARLY_CLOSE_ENABLED` : PROPOSITION à valider par Maxime, **ne pas allumer sans son accord** (`src/lib/tower-challenge-voting.ts`, `isEarlyVoteCloseEnabled`, option `earlyClose` de `evaluateChallengeVote` ; sélection SQL des défis à clôturer dans `src/lib/tower-challenges.ts`) : un défi Tower en validation est validé dès 1 h après l'ouverture du vote quand le quorum (1 votant distinct de l'auteur) est atteint ET qu'aucun vote ❌ n'est présent, au lieu d'attendre 24 h ; jamais pendant la prolongation de 24 h, jamais avec un seul ❌, jamais sans votant ; clôture par le cron `notification-executor` ou « Voir le résultat », plafond quotidien de récompenses inchangé. Risque : deux amis (l'auteur et un votant complice) peuvent se valider mutuellement en une heure, sans contradiction possible ensuite. Valeur exacte `true`, ÉTEINT par défaut : éteint = règle historique (24 h, plus 24 h une seule fois sans quorum). Sans migration ; exige `TOWER_CHALLENGES_ENABLED` (docs/TOWER_VOTES_DISCORD.md). Valeur Production : non relevée. Allumage dans Vercel par ChatGPT, jamais par un agent.


---

## Règles pour chaque lot

1. **Un lot à la fois.** Le lot suivant ne commence que lorsque **toutes** les vérifications du lot précédent sont cochées.
2. **Où** : Vercel → projet `gamenight` → Settings → Environment Variables → **Production seulement**. Pas Preview, pas Development.
3. **Comment** : pour chaque variable du lot, « Add New », nom exact, valeur exacte `true`. Type « Plain » (ce ne sont pas des secrets). Si la variable existe déjà en « Sensitive » avec une valeur cachée, la **remplacer** par `true`.
4. Puis **un seul Redeploy** du dernier déploiement de Production. Attendre « Ready ».
5. **Juste avant** chaque lot qui écrit en base ou dans Discord (lots B, E, G, H) : créer une **branche de sauvegarde Neon** (Console Neon → Branches → Create branch depuis `production`, nom `avant-lot-X-AAAAMMJJ`). Neon gratuit ne garde que 6 h d'historique.
6. **Vérifier** pendant 30 minutes : les contrôles du lot, et Vercel → Logs (aucune erreur 500).
7. **Retour arrière** (identique pour tous les lots) : supprimer les variables du lot (ou mettre `false`), puis Redeploy. Aucune donnée n'est perdue : une fonction éteinte garde ses données en base.

## C102 — Import des rangs compétitifs

**État du code :** route `/api/cron/game-rank-import`, désactivée par défaut avec `GAME_RANK_IMPORT_ENABLED` absent/vide. Elle exige `CRON_SECRET`. Elle traite les comptes que le membre a déclarés dans `/profil/parametres`, par lots limités ; les profils sont chargés seulement à l’affichage, jamais à chaque appel de page.

**Variables de Production :** ne rien ajouter avant d’avoir vérifié les clés et la preuve sur préproduction. Noms à obtenir : `RIOT_LOL_API_KEY`, `RIOT_TFT_API_KEY`, `RIOT_VALORANT_API_KEY`, `RIOT_RSO_CLIENT_ID`, `RIOT_RSO_CLIENT_SECRET`, `FACEIT_API_KEY`, `HYPIXEL_API_KEY`. `STEAM_API_KEY` est déjà utilisée par le projet. Paramètres Riot sans secret : `RIOT_PLATFORM_REGION` (défaut `euw1`) et `RIOT_ROUTING_REGION` (défaut `europe`). L’import VALORANT reste désactivé en attendant l’approbation Riot Production et le parcours RSO obligatoire d’opt-in. Voir [CLES_API.md](CLES_API.md) pour les procédures, limites et la demande de clé Riot à compléter par Maxime.

**Cadence conseillée après validation :** cron-job.org, `/api/cron/game-rank-import`, une fois par jour, en-tête `Authorization: Bearer <CRON_SECRET>`. Aucun cron n’est créé automatiquement par le code.

**Prérequis avant allumage :** clés de Production valides, confidentialité et consentement vérifiés, tests de préproduction avec comptes de test, et contrôle des quotas fournisseurs. Le repli est le niveau déclaratif ; une erreur d’API ne remplace pas un rang par une valeur vide.

## Avant le lot A1 (prérequis communs)

| # | Geste | Qui | Fait ? |
| --- | --- | --- | --- |
| P1 | Lire en clair les variables « Sensitive » `NOTIFICATION_EXECUTOR_ENABLED`, `DISCORD_BOT_SESSION_ANNOUNCE_ENABLED`, `DISCORD_BOT_TOURNAMENT_ANNOUNCE_ENABLED`, `DISCORD_DM_*`, `COMMUNITY_*`. Si l'une n'est pas `true`, décider avec Maxime avant de continuer. | Maxime | ☐ |
| P2 | Enregistrer les 15 commandes Discord (`/admin/discord-commands`, reprise automatique depuis #518), puis retirer `DISCORD_COMMAND_REGISTRATION_ENABLED` et son secret | ChatGPT | ☐ |
| P3 | Importer le catalogue : `/tower-admin importer` (89 défis solo une fois #525 fusionnée, 86 avant), puis `/tower-admin importer-equipe` après le lot A2 (30 défis d'équipe, exige les équipes activées sur le serveur) | ChatGPT | ☐ |
| P4 | Plan [PERMISSIONS_BOTS.md](PERMISSIONS_BOTS.md) appliqué (plus aucun bot Administrateur) | ChatGPT | ☐ |
| P5 | Décision de capacité prise ([CAPACITE.md](CAPACITE.md)) | Maxime | ☐ |
| P6 | Migrations des PR #525, #526 et #527 appliquées (le run « Migrations Production » s’exécute automatiquement à la fusion, sans approbation ; vérifier qu’il est vert) | Maxime | ☐ |

---

## Lot A1 — PREMIER LOT (7 variables, affichage seulement)

> **État du 27/11** : `ADMIN_DASHBOARD_V2_ENABLED` est déjà allumé en Production (ajouté le 24/11). Ne pas le recréer ; faire le contrôle 7.

> **Pourquoi celui-là d’abord** : chaque variable est déjà codée et testée (tests Vitest indiqués), **aucune n’écrit dans la base ni dans Discord**, aucune migration n’est nécessaire, et éteinte, chacune rend exactement l’ancien affichage. Les 7 se posent ensemble puis **un seul Redeploy**.

| # | Variable (nom exact) | Valeur | Ce qui change | Testée par |
| --- | --- | --- | --- | --- |
| 1 | `LAUNCH_TEXTS_ENABLED` | `true` | Page de connexion : « L’accès est réservé aux membres du serveur Discord The Tower » (+ lien « Rejoindre le serveur » si `DISCORD_INVITE_URL` est une adresse valide) ; phrase sur les étages sur `/tower` et `/ascension` ; `/sessions/[id]` ne montre plus la présence vocale ni la galerie quand elles ne sont pas configurées | `LoginLanding.launch.test.tsx`, `tower/page.launch.test.tsx`, `ascension/page.test.tsx` |
| 2 | `NAV_TOWER_ENABLED` | `true` | Lien « The Tower » dans le menu (ordinateur et tiroir mobile) | `Sidebar.test.tsx`, `launch-texts.test.ts` |
| 3 | `PAGE_TITLES_ENABLED` | `true` | Titre d’onglet « Nom de la page · GameNight » | `page-title.test.ts`, `page-metadata-coverage.test.ts` |
| 4 | `PAGE_TITLES_DYNAMIC_ENABLED` | `true` | Titre dynamique avec le nom du jeu (`/jeux/[id]`) ou du pote (`/potes/[id]`) ; **exige le n° 3** ; le nom n’est lu que pour une session valide (un visiteur déconnecté voit le titre générique) | `dynamic-page-title.test.ts`, `s0-access-controls.integration.test.ts` |
| 5 | `GUIDE_V2_ENABLED` | `true` | `/guide` : sections « Jouer maintenant » et « Tournois » | `guide-sections.test.ts` |
| 6 | `MEDIA_PRIVACY_ENABLED` | `true` | Bande-annonce YouTube chargée seulement après « Afficher la vidéo » (aucune requête vers YouTube avant) ; case « accord des personnes reconnaissables » dans la galerie | `GameTrailer.test.tsx`, `SessionGallery.test.tsx`, `sessions/actions/gallery.test.ts` |
| 7 | `ADMIN_DASHBOARD_V2_ENABLED` | `true` | `/admin/tableau-de-bord` (lecture seule, admins) : candidatures, envois Discord échoués, contestations, rôles et salons contre les limites 250 / 500 (lit Discord, n’y écrit jamais) | `admin-dashboard-v2.test.ts`, `tableau-de-bord/page.test.tsx` |

**Comment** : règles ci-dessus (Production seulement, type « Plain », valeur exacte `true`, **un seul Redeploy**, attendre « Ready »). Pas de branche de sauvegarde Neon nécessaire (aucune écriture).

**À vérifier après le redéploiement (30 minutes)**
1. Déconnecté, sur la page de connexion : la phrase « L’accès est réservé aux membres du serveur Discord The Tower » est présente ; le lien « Rejoindre le serveur » apparaît seulement si `DISCORD_INVITE_URL` est valide.
2. Connecté, ordinateur et téléphone (tiroir) : « The Tower » est dans le menu.
3. L’onglet du navigateur affiche « Soirées · GameNight » (nom de la page + « · GameNight ») sur `/sessions`, et le nom du jeu sur une fiche `/jeux/[id]`.
4. `/guide` : les sections « Jouer maintenant » et « Tournois » sont là.
5. Fiche d’un jeu avec bande-annonce : le texte « Cette vidéo vient de YouTube (Google) ; ton adresse IP lui sera transmise » et le bouton « Afficher la vidéo » remplacent la vidéo ; elle ne se charge qu’après le clic.
6. `/tower` et `/ascension` : la phrase « Ton niveau, ton étage XP et ton rang XP sont conservés ; tes étages Tower repartent de zéro » est affichée.
7. `/admin/tableau-de-bord` s’ouvre avec un compte administrateur et affiche les rôles et salons du serveur ; avec un compte non administrateur : redirection vers l’accueil.
8. Vercel → Logs : aucune erreur 500 pendant 30 minutes.

**Retour arrière** : supprimer les 7 variables (ou mettre `false`), puis **Redeploy**. Aucune donnée n’est touchée : l’ancien affichage revient. Pour un seul défaut : ne retirer que la variable concernée (en retirant le n° 3, retirer aussi le n° 4).

---

## Lot A2 — Administration des communautés (écrit en base, via l’interface)

**Variables (2)** : `COMMUNITY_ADMIN_ENABLED`, `HOME_V2_ENABLED` (page de comparaison `/accueil-v2`, non liée : facultative).

**Vérifier après le redéploiement**
- `/admin` montre l’onglet « Communautés ». `/accueil-v2` s’ouvre si `HOME_V2_ENABLED` est posée (404 sinon).
- Dans `/admin` → Communautés : activer pour The Tower, dans la carte du serveur, les réglages **The Tower (défis)** (ajouté le 24/11 : jusque-là AUCUN écran ne le proposait, il se posait par SQL), **équipes**, **petites annonces de joueurs** et **jeux gratuits** (prérequis des lots B, C, E et F). Chemin exact : `/admin` → onglet « Communautés » → carte du serveur The Tower → ligne « The Tower (défis) » → bouton « Activer » ; un message « Réglage « The Tower (défis) » enregistré. » confirme. Réservé aux administrateurs de l'application (compte dans `ADMIN_DISCORD_IDS`), journalisé sur `/admin/journal` (action `community.tower_challenges`), aucun message Discord. Ne **pas** activer la galerie (Q6 : pas de galerie dans l’application, voir lot H).

**Retour arrière** : supprimer les 2 variables, Redeploy (les réglages activés restent en base et sans effet).

---

## Lot B — The Tower complète

> **État du 27/11** : les 7 variables de ce lot sont déjà allumées en Production (23–25/11). Ne pas les recréer ; faire les contrôles réels ci-dessous.

**Prérequis** : P2, P3 faits ; salon des preuves configuré (`TOWER_DISCORD_CHANNEL_ID`, déjà présent).

**Variables (7)** : `TOWER_DISCORD_VOTES_ENABLED`, `TOWER_SEASON_AWARDS_ENABLED`, `TOWER_CHALLENGE_PROPOSALS_ENABLED`, `TOWER_CHALLENGE_REPLACEMENT_ENABLED`, `TOWER_IRREGULAR_GRANTS_ENABLED`, `TOWER_STEAM_AUTOVALIDATE_ENABLED`, `TOWER_TEAM_DAILY_ENABLED`.

**Défi de 18 h (décision du 24/11/2026)** : UNE seule source, la tâche cron-job.org `/api/cron/tower-team-daily` à **18:05 Europe/Paris** (fuseau de la tâche = Europe/Paris, donc l'heure d'été est gérée ; la route refuse de toute façon avant 18:00 et un second appel le même jour est sans effet, clé `team-<jour>`). Le workflow GitHub `tower-team-daily.yml` est **désactivé en laissant la variable d'Actions `TOWER_TEAM_DAILY_ENABLED` absente (ou la supprimer)** : sans elle, il se termine sans rien appeler. Ne pas supprimer le fichier du workflow. Ajouter aussi sur cron-job.org un appel toutes les 10 min à `/api/cron/tower-steam-autovalidate` (en-tête `Authorization: Bearer <CRON_SECRET>`).

**Vérifier**
- Une preuve déposée arrive dans le salon des preuves avec les boutons ✅/❌ et un fil. Un vote d'un compte présent depuis au moins 3 jours compte.
- `/tower/propositions` s'ouvre pour un Ranker et est refusée sous 30 étages. `/admin/tower-propositions` liste la proposition.
- **Accès exact (ces deux écrans répondent 404, jamais « refusé », quand une condition manque)** : (1) `TOWER_CHALLENGES_ENABLED` ET l'interrupteur de l'écran valent exactement `true` en Production, et le site a été redéployé après leur création ; (2) le réglage « The Tower (défis) » est activé pour le serveur affiché (`/admin` → Communautés → carte du serveur → « The Tower (défis) » → « Activer ») ; (3) le serveur affiché dans le sélecteur est celui où le compte est **staff du serveur** : rôle de communauté `Membership.role` = `OWNER` ou `ADMIN` pour ce serveur, OU **administrateur de l'application** (`User.role = ADMIN` ou identifiant dans `ADMIN_DISCORD_IDS`) ET membre ACTIF de ce serveur (règle ajoutée le 24/11, `community-staff-role.ts`). Le rôle de communauté vaut `MEMBER` par défaut et n'est **jamais lu depuis les permissions Discord** (la connexion ne lit que la liste des serveurs) : être propriétaire du serveur Discord ne suffit donc pas, il faut que la base le dise. Pour poser le rôle de propriétaire (à faire exécuter par Maxime, jamais par Claude) : `UPDATE "Membership" SET role = 'OWNER' WHERE "communityId" = (SELECT id FROM "Community" WHERE "discordGuildId" = '553922938101825536') AND "userId" = (SELECT id FROM "User" WHERE "discordName" = '!!ZeyFro');` (vérifier avant avec le même `SELECT` : une seule ligne). Lecture seule pour vérifier le rôle : `SELECT role FROM "Membership" WHERE "userId" = '<id>' AND status = 'ACTIVE';`.
- Sur `/tower`, le bouton « Remplacer » apparaît pour un défi dont le jeu n'est pas possédé.
- `/admin/tower-irregular` permet de donner et retirer le grade (mêmes conditions d'accès que ci-dessus).
- Rôle Discord « Irregular » donné directement dans Discord : après le passage suivant de `/api/cron/booster-sync`, `/tower/palmares` du membre affiche « Rang : Irregular » ; rôle retiré dans Discord = grade retiré au passage suivant (une attribution faite sur `/admin/tower-irregular` n'est jamais retirée par cette synchro). Voir « Variables ajoutées le 30/11/2026 ».
- Le lendemain à 18 h 05 (heure de Paris) : un défi d'équipe est attribué (cron-job.org → tâche `tower-team-daily` : dernier résultat 200).
- Un défi « mesurable Steam » se valide seul pour un profil Steam public.

**Retour arrière** : supprimer les 7 variables (et la variable GitHub), Redeploy.

---

## Lot C — Profil et joueurs

> **État du 27/11** : les 10 variables de ce lot sont déjà allumées en Production (23–24/11). Ne pas les recréer ; faire les contrôles réels ci-dessous.

**Variables (10)** : `PROFILE_VISIBILITY_ENABLED`, `GAME_LEVELS_ENABLED`, `GAME_LEVELS_MATCHMAKING_ENABLED`, `GAME_PLATFORMS_ENABLED`, `DISCORD_CONNECTIONS_SCOPE_ENABLED`, `PROFILE_CUSTOMIZATION_ENABLED`, `WHO_PLAYS_TONIGHT_ENABLED`, `NOTIFICATION_CENTER_ENABLED`, `PLAYER_MATCHING_ENABLED` (après P6), `POTES_FRIENDS_ENABLED` (migration `friendships` appliquée, PR Code 7).

**Vérifier**
- `/profil/parametres` : masquer son profil. Un autre compte ne le voit plus dans `/potes`, mais le voit toujours dans les soirées communes.
- Déclarer un niveau sur un jeu, le voir sur `/potes/[id]` et filtrer `/joueurs` par niveau.
- `/bibliotheque/plateformes` s'ouvre ; une fiche de jeu affiche plateformes et crossplay.
- « Importer mes comptes liés » demande d'abord un accord ; les valeurs arrivent en suggestions.
- `/profil/personnalisation` : acheter une couleur avec de l'XP, la voir sur `/profil`.
- `/ce-soir` : se déclarer dispo pour 1 à 3 jeux.
- `/notifications` s'ouvre et liste les notifications.
- **« Jouer maintenant »** (`NOTIFICATION_CENTER_ENABLED` allumé) : `/jouer-maintenant` affiche « Prévenir qui ? (0/N) » avec **personne de coché** et la phrase « Personne n’est prévenu tant que tu ne coches pas des potes » ; cocher un pote puis Démarrer n’envoie le MP qu’à lui. (Éteint : tous cochés, comme avant.)
- **Potes = amis** (`POTES_FRIENDS_ENABLED`) : `/potes` ne montre plus que les amis (au début : « Tu n’as pas encore d’ami »). Chercher un pseudo (2 lettres minimum) : un membre du serveur apparaît avec « Demander en ami » ; un profil masqué n’apparaît jamais. Avec un second compte : « Demandes reçues » → Accepter ; les deux se voient alors dans `/potes` et ouvrent leurs fiches. Un non-ami ouvert par lien (`/potes/[id]`) montre une fiche réduite (pseudo, bouton, soirées « publique » ou « privée, sur invitation » sans détail), jamais son niveau, ses badges ni sa bibliothèque.
- `/profil/parametres` : remplir « Pour trouver des partenaires » ; `/potes` : filtrer par langue, et voir « Partenaires compatibles » (jamais un profil masqué).

**Retour arrière** : supprimer les 10 variables, Redeploy.

**Hors R2 — `PLAYER_CLASSIFIED_FORUM_RELAY_ENABLED` (relais forum des annonces de joueurs, D3, PR #639)** : NE PAS l'ajouter aux 10 variables ci-dessus ; un allumage à part, après la fusion de #639 et le « Migrations Production » vert (`20261126220000_player_classified_forum_relay`, `20261126221000_player_classified_forum_marks`). Prérequis : `NOTIFICATION_EXECUTOR_ENABLED` et `DISCORD_BOT_TOKEN` posés, le forum « 🔎・recherche-de-joueurs » existe sur le serveur lié, le bot a la permission « Gérer les fils » ([PERMISSIONS_BOTS.md](PERMISSIONS_BOTS.md)). Vérifier avec deux comptes de test : une annonce crée UN post ; un profil masqué n'en crée aucun ; retirer l'annonce supprime le post ; « 🟢 Dispo ce soir » n'en crée aucun ; 3 pings par jour au plus. Retour arrière : supprimer la variable, Redeploy (les posts déjà créés restent ; à retirer à la main).

---

## Lot D — Soirées

**Variables (8)** : `SESSION_PREPARATION_ENABLED`, `SESSION_SERIES_CANCEL_ENABLED`, `SESSION_CHRONICLES_ENABLED`, `VOTE_VETO_ENABLED`, `ROULETTE_PLAYER_FILTER_ENABLED`, `GAME_PREPARATION_TIME_ENABLED`, `CALENDAR_SUBSCRIPTIONS_ENABLED`, `DISCORD_BOT_INSTANT_SESSION_INVITE_ENABLED`.

**Vérifier**
- Une soirée planifiée montre la checklist de préparation.
- Une série récurrente peut être annulée pour les dates à venir, après confirmation.
- Une soirée terminée accepte une chronique de son créateur.
- Le veto d'un jeu au vote marche (un par personne).
- La roulette ne tire que des jeux adaptés au nombre d'inscrits.
- Une fiche de jeu accepte une durée de préparation.
- `/calendrier` donne un lien d'abonnement privé, et le révoquer le coupe.
- « Jouer maintenant » envoie un MP d'invitation.

**Retour arrière** : supprimer les 8 variables, Redeploy.

**Salons d'équipe : catégorie et noms (04/12/2026)** — variable optionnelle non secrète `DISCORD_TEAM_SPACES_CATEGORY_ID` (identifiant Discord de la catégorie « LE HALL DES ÉQUIPES », format snowflake comme `TOWER_DISCORD_COMMANDS_CHANNEL_ID`), à poser dans Vercel par ChatGPT (à ajouter aussi à `.env.example`). Le NOUVEAU salon d'équipe (un seul salon texte privé par équipe, plus aucun vocal depuis le 05/12/2026) y est créé ; les vocaux déjà existants restent gérés (archivage, restauration, suppression à la dissolution) mais ne sont jamais recréés ; les espaces existants ne sont ni déplacés ni renommés. Absente, invalide ou catégorie introuvable (absente du serveur, ou erreur Discord 10003 à la création) : salons créés sans catégorie, avec un avertissement dans les journaux (sans identifiant), sans échec ni boucle de reprise. Les permissions restent explicites sur chaque salon (@everyone sans « Voir le salon », un accès nominatif par membre) : un salon n'hérite rien de la catégorie. Noms : d'après l'équipe seule, sans identifiant ni préfixe ; salon texte `apex-squad` pour « Apex Squad » ; suffixe `-2`, `-3` seulement si le nom est déjà pris par un autre espace d'équipe ou un salon texte de la catégorie ; nom vide après nettoyage : `equipe`. Accès : membres et bot seulement, @everyone refusé ; plafond de gestion 50 membres (50 overwrites + @everyone, sous la limite Discord de 100 par salon). Un espace déjà créé garde son nom (archivage = préfixe `archive-` ajouté puis retiré). Un nom ne désignant plus une équipe, seul le lien `DiscordTeamSpace` identifie un salon ; les anciens salons (nom avec identifiant) sont retrouvés par leur ancien nom. Retour arrière : retirer la variable (les salons existants restent où ils sont).

---

## Lot E — Équipes et tournois

**Prérequis** : équipes activées pour le serveur (lot A2).

**Variables (8)** : `TEAM_APPLICATIONS_ENABLED`, `TEAM_RECRUITMENT_CRITERIA_ENABLED`, `TEAM_RECRUITERS_ENABLED`, `TEAM_RIVALRIES_ENABLED`, `TOURNAMENT_SCORES_ENABLED`, `TOURNAMENT_PREDICTIONS_ENABLED`, `TOURNAMENT_TEAMS_ENABLED`, `TEAM_CAPTAIN_HANDOVER_ENABLED`. Plus `TEAM_CAPTAIN_HANDOVER_MODE` **laissé vide** (simulation) la première semaine.

**Hors Vercel** : sur cron-job.org, ajouter `/api/cron/team-applications`, `/api/cron/tournament-teams` et `/api/cron/team-captain-handover`, une fois par heure.

**Vérifier**
- `/equipes/candidatures` : candidater, puis accepter (capitaine ou recruteur). Un MP arrive au capitaine.
- `/equipes/gestion` : enregistrer des critères de recrutement.
- `/equipes/[id]/rivalites` : proposer un défi, l'accepter, déclarer et confirmer un résultat.
- Un tournoi accepte la saisie d'un score et des pronostics avant le lancement.
- `/tournois/equipes` : créer un tournoi par équipes à 2 équipes et confirmer un résultat des deux côtés.

**Retour arrière** : supprimer les 8 variables, Redeploy.

---

## Lot F — Mémoire du serveur, jeux gratuits, projets

**Prérequis** : petites annonces et jeux gratuits activés pour le serveur (lot A2) ; un salon d'annonces des jeux gratuits choisi dans `/admin` → Communautés.

**Variables (7)** : `COMMUNITY_QUICK_POLLS_ENABLED`, `COMMUNITY_GAME_GRAVEYARD_ENABLED`, `COMMUNITY_EXPRESSIONS_ENABLED`, `COMMUNITY_HIGHLIGHTS_ENABLED`, `FREE_GAME_FEED_ENABLED`, `DISCORD_BOT_FREE_GAME_ANNOUNCE_ENABLED`, `PROJECT_ORGANIZER_ENABLED`.

**Vérifier**
- `/profil/lore` : un sondage éclair, une épitaphe (admin), une expression (admin) et un exploit.
- `/jeux-gratuits` affiche des offres GamerPower, et une annonce part dans le salon choisi.
- `/projets` : créer un projet, valider une entrée ; un fil public et un fil privé apparaissent dans Discord.

**Retour arrière** : supprimer les 7 variables, Redeploy.

---

## Lot G — Écritures Discord (rôles, salons, signalement)

> **État du 27/11** : `DISCORD_ROLE_COMMAND_ENABLED`, `DISCORD_ROLE_AUTOCREATE_ENABLED`, `DISCORD_TEAM_SPACES_ENABLED`, `SESSION_VISIBILITY_ENABLED` et `DISCORD_BOOSTERS_ENABLED` sont déjà allumés en Production (23–24/11). Les autres variables du lot restent à traiter selon l'accord de Maxime ; faire les contrôles réels ci-dessous.

**Prérequis** : P4 (plus aucun bot Administrateur, GameNight avec ses 13 permissions, dont « Mentionner @everyone, @here et tous les rôles ») ; **suppression des 134 rôles « Étage »** confirmée (déjà faite le 20/11) ; un salon staff privé pour les signalements.

**Variables (12)** : `DISCORD_REPORT_COMMAND_ENABLED`, `DISCORD_ROLE_COMMAND_ENABLED`, `DISCORD_ROLE_AUTOCREATE_ENABLED`, `DISCORD_PROFILE_COMMAND_ENABLED`, `DISCORD_PROFILE_VISUALS_ENABLED`, `DISCORD_GAME_VOTE_ACTIVITY_ENABLED`, `DISCORD_PROJECT_COMMAND_ENABLED`, `DISCORD_PROJECT_WRITE_ENABLED`, `DISCORD_TEAM_SPACES_ENABLED`, `SESSION_VISIBILITY_ENABLED`, `DISCORD_BOOSTERS_ENABLED`, `TOWER_ONBOARDING_PANEL_ENABLED`. Plus trois identifiants non secrets : `DISCORD_REPORT_STAFF_CHANNEL_ID` (salon staff), `TOWER_DISCORD_WELCOME_CHANNEL_ID` (salon d'accueil) et `NEXT_PUBLIC_DISCORD_ACTIVITY_CLIENT_ID` (client public du SDK).

`DISCORD_GAME_VOTE_ACTIVITY_ENABLED` reste vide/éteint par défaut. L’Activity C099 (`/discord/activity`) utilise `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` et `DISCORD_ACTIVITY_REDIRECT_URI` pour l’échange OAuth côté serveur ; elle requiert un compte Discord déjà lié à GameNight et une adhésion active. Chaque vote est limité à l’instance Discord courante et expire après 24 h. Aucun bot Gateway permanent n’est utilisé.

**Hors Vercel** : sur cron-job.org, ajouter `/api/cron/booster-sync` une fois par heure.

**Vérifier**
- Clic droit sur un message → « Signaler » : un ticket arrive dans le salon staff, sans mention.
- `/role` donne un rôle de jeu existant ; un rôle absent est créé (sans permission) dans la minute.
- `/profil` répond en privé.
- Une nouvelle équipe reçoit un salon texte et un vocal privés.
- Une soirée « publique » apparaît dans « Soirées ouvertes » ; son fil et son vocal privés sont créés 30 min avant.
- Un booster reçoit le rôle « Soutien de la Tour » ; `/soutiens` le liste.

**Soirée publique : ce qui est vraiment posté dans #soirées (B01, constat du 29/11, aucun interrupteur modifié).** La seule publication dans le salon est le **ping du rôle de jeu** (Q19) ; l'annonce détaillée reste dans le fil privé. Elle part seulement si **toutes** ces conditions sont réunies : `NOTIFICATION_CENTER_ENABLED` et `SESSION_VISIBILITY_ENABLED` à `true` (déjà le cas en Production), soirée « Publique » ou « Sur candidature », **un seul jeu** (proposé ou retenu), **au moins un abonné opt-in** à ce jeu, et un **rôle Discord existant et unique** pour ce jeu. Sans abonné ou sans rôle, aucun message dans #soirées : c'est voulu (Q19), pas une panne. Cause du constat : le ping n'était enfilé qu'à la création, avant l'ajout du jeu ; il l'est désormais aussi à l'ajout d'un jeu, au tirage et à la clôture du vote. À vérifier en réel : une soirée publique avec un seul jeu ayant un abonné opt-in et un rôle.

**Retour arrière** : supprimer les 10 variables, Redeploy. Les rôles et salons déjà créés restent : les supprimer à la main si besoin, rien n'est supprimé automatiquement.

### Lot G2 — Autres commandes Discord (7)

`DISCORD_SESSION_COMMAND_ENABLED`, `DISCORD_SESSION_WRITE_ENABLED`, `DISCORD_TOURNAMENT_COMMAND_ENABLED`, `DISCORD_TOURNAMENT_WRITE_ENABLED`, `DISCORD_PLAYER_COMMAND_ENABLED`, `DISCORD_PLAYER_WRITE_ENABLED`, `DISCORD_BOOSTER_ENABLED`.

**Vérifier** : `/soiree`, `/tournoi`, `/joueurs` et `/boost` répondent en privé ; les commandes d'écriture créent bien l'objet sur le site.

**Retour arrière** : supprimer les 7 variables, Redeploy.

---

## Lot H — Données et médias (chacun demande une décision, voir [QUESTIONS_MAXIME.md](QUESTIONS_MAXIME.md))

| Variable | Prérequis | Vérifier | Retour arrière |
| --- | --- | --- | --- |
| `RETENTION_CLEANUP_ENABLED` + `RETENTION_CLEANUP_MODE` | Q5 : **oui** (23/11). **D'abord une semaine sans `MODE`** (simulation), puis `MODE=execute` | `/api/cron/retention-cleanup` rapporte ce qu'il **aurait** supprimé ; relire avant de passer en `execute` | Retirer `MODE` (retour à la simulation) |
| `WEB_PUSH_ENABLED` + `WEB_PUSH_VAPID_SUBJECT`, `WEB_PUSH_VAPID_PUBLIC_KEY`, `WEB_PUSH_VAPID_PRIVATE_KEY` | Q7 : **oui** (23/11). Suivre [WEB_PUSH_VAPID.md](WEB_PUSH_VAPID.md) ; la clé privée en **Sensitive** | S'abonner sur un appareil, recevoir une notification de test | Supprimer les 4 variables |
| ~~`SESSION_VIDEO_ENABLED`~~ | Q6 : **NE PAS ALLUMER** (23/11). Les photos vont sur Discord : poser `DISCORD_PHOTOS_CHANNEL_ID` (salon 📸・photos-soirées) pour afficher le lien sur la page d'une soirée | La page d'une soirée montre « Photos de la soirée sur Discord » | Supprimer `DISCORD_PHOTOS_CHANNEL_ID` |
| `VOICE_PRESENCE_ENABLED` | Q8 : **oui** (23/11), avec les 4 migrations du vocal (déjà appliquées en Production : 151/151 au relevé du 22/11, à revérifier). Consentement de chacun, durée 30 jours | Soirée de test configurée : durées visibles par le créateur seulement | Supprimer la variable (la purge des données continue) |
| `RETENTION`… et `CSP_REPORT_ENABLED` | Après la PR sécurité (CSP bloquante) | `/api/csp-report` reçoit des rapports | Supprimer la variable |

---

## Lot I — Surveillance de l'hébergement (alerte avant saturation)

**Variable (1)** : `HOSTING_ALERT_ENABLED` = `true` (Production). Facultatif : `HOSTING_STORAGE_LIMIT_BYTES` (défaut 1 Go = 1073741824).

**Hors Vercel** : sur cron-job.org, **un appel par jour** à `GET /api/cron/hosting-usage` avec l'en-tête `Authorization: Bearer <CRON_SECRET>` et la **notification d'échec par e-mail activée** (le service traite tout code hors 2xx comme un échec).

**Vérifier**
- Appel manuel avec le bon secret : HTTP **200** et un corps `{"status":"ok","level":"ok",...}` avec la taille de la base (22 Mo ≈ 2 % le 22/11). Sans secret : 401.
- Sans clé Neon, le corps rappelle « Temps de calcul Neon du mois : à relever à la main » : **relever Neon → Billing chaque semaine**, alerte à 70 h sur 100 h.
- Mesure du calcul (facultative, **à décider par Maxime** : docs/HEBERGEMENT.md, « Temps de calcul Neon ») : `HOSTING_COMPUTE_ENABLED=true`, `NEON_API_URL`, `NEON_API_KEY`, `NEON_PROJECT_ID`. Le corps contient alors une mesure `compute`, à comparer à Neon → Billing. Retour arrière : supprimer ces variables et révoquer la clé dans Neon.
- Pour tester l'alerte sans rien casser : `HOSTING_STORAGE_LIMIT_BYTES` à `20000000` (20 Mo), appel manuel : HTTP **503** `{"status":"alert"}` et e-mail du moniteur ; remettre la valeur d'origine.

**Retour arrière** : supprimer `HOSTING_ALERT_ENABLED` (et l'appel du moniteur), Redeploy. Aucune donnée n'est écrite.

---

## Lot J — Compléments (variables restantes, à poser avec le lot indiqué)

> Relevé du 24/11/2026 : cette section couvre les 19 interrupteurs d'`.env.example` qui n'étaient dans aucun lot. Ensemble avec les lots A à I, **tous** les interrupteurs du dépôt sont maintenant décrits ici. Valeur exacte `true` partout, Production seulement, type « Plain ».

**Déjà allumés en Production (rien à poser, seulement vérifier au prérequis P1)** : `TOWER_CHALLENGES_ENABLED`, `TOWER_DISCORD_ANNOUNCE_ENABLED`, `COMMUNITY_ISOLATION_ENABLED`, `COMMUNITY_PICKER_ENABLED`, `COMMUNITY_CHANNELS_ENABLED`, `DISCORD_DM_SESSION_ENABLED`, `DISCORD_DM_TOURNAMENT_ENABLED`, `DISCORD_DM_ROULETTE_ENABLED`. Si l'un n'est pas `true`, arrêter et prévenir Maxime : l'ordre des lots suppose qu'ils le sont.

| Variable | À poser avec | Prérequis | Vérifier après le redéploiement | Retour arrière |
| --- | --- | --- | --- | --- |
| `LEGAL_PAGES_ENABLED` + `LEGAL_PUBLISHER`, `LEGAL_PUBLICATION_DIRECTOR`, `LEGAL_CONTACT_EMAIL`, `LEGAL_MIN_AGE` | R1 (affichage seulement) | **Poser les 4 valeurs AVANT** `LEGAL_PAGES_ENABLED` : une variable vide s'affiche « À COMPLÉTER » en public. Valeurs à demander à Maxime (éditeur, directeur de publication, e-mail de contact, âge minimum) ; le lien d'e-mail a pour texte visible « ZeyFro » (Q13). Les textes sont provisoires : à faire relire par un juriste | `/mentions-legales`, `/confidentialite` et `/conditions` s'ouvrent sans « À COMPLÉTER » ; liens dans le pied de page et sur la page de connexion ; `/confidentialite` liste les cookies | Supprimer `LEGAL_PAGES_ENABLED` (les 3 pages répondent 404, les liens disparaissent) |
| `SKIP_LINK_ENABLED` | R1 | Aucun | Sur n'importe quelle page, appuyer sur Tab : le lien « Aller au contenu » apparaît en premier | Supprimer la variable |
| `STEAM_NOW_PLAYING_ENABLED` | R1 | Migration `steam_now_playing` (appliquée automatiquement à la fusion : vérifier que le dernier run « Migrations Production » est vert) ; `STEAM_API_KEY` déjà posée | `/potes` : un pote qui joue affiche « En jeu » (un seul appel Steam groupé) | Supprimer la variable |
| `ACCOUNT_DELETION_ENABLED` | R3 (avec les lots D/E) | Migration `20261121100000_account_deletion_log` appliquée (même contrôle). **Tester UNIQUEMENT avec un compte de test dédié** : la suppression anonymise le compte de façon irréversible ([SUPPRESSION_COMPTE.md](SUPPRESSION_COMPTE.md)) | `/profil/compte` s'ouvre ; l'export JSON se télécharge (`/api/compte/export`) ; avec la variable absente la page et l'export répondent 404 | Supprimer la variable (404) ; les comptes déjà anonymisés le restent |
| `DISCORD_THREAD_CLEANUP_ENABLED` (sans `DISCORD_THREAD_CLEANUP_MODE`) | R5 | Permission Discord « Gérer les fils » pour le bot. **Une semaine en simulation** (comme Q5) | `/api/cron/discord-thread-cleanup` rapporte ce qu'il **aurait** archivé ou supprimé ; relire avant tout `execute` | Supprimer la variable |
| `DISCORD_THREAD_CLEANUP_MODE=execute` | Après une semaine de simulation relue par Maxime | Décision de Maxime (suppression réelle de fils) | Un fil terminé est archivé puis supprimé au passage suivant | Retirer `MODE` (retour à la simulation) |
| `DISCORD_THREAD_CLOSE_ON_END_ENABLED` | Avec `MODE=execute` seulement | Le nettoyage ci-dessus est en `execute` | Le fil d'une soirée est archivé dès sa fin | Supprimer la variable |
| `TOWER_DISCORD_PREFLIGHT_ENABLED` | Le temps d'un contrôle, puis à retirer | Compte administrateur ; `DISCORD_BOT_GUILD_ID` posée | `GET /api/admin/tower-preflight` (administrateur) liste les salons du serveur en lecture seule ; sans la variable : 404 | Supprimer la variable |
| `COMMUNITY_AUTO_CREATE_ENABLED`, `COMMUNITY_SETUP_COMMAND_ENABLED` | **Ne pas allumer** tant que The Tower est le seul serveur | Exigent `DISCORD_APP_PUBLIC_KEY` et un second serveur | — | — |
| `DISCORD_ROLE_SELF_CREATION_ENABLED` | **Ne pas allumer** | Remplacé par `DISCORD_ROLE_AUTOCREATE_ENABLED` (lot G, création par la file, jamais en direct) | — | — |
| `VOICE_PRESENCE_WORKER_MODE` | **Ne jamais poser sur Vercel** | Réservé au worker auto-hébergé du vocal ; vide partout ailleurs | — | — |

## Regroupement en 6 redéploiements, R0 à R5 (moins de codes 2FA)

Principe : une même fenêtre de redéploiement peut porter plusieurs lots **tant qu'ils ne partagent pas de risque** ; chaque redéploiement est suivi de 30 minutes de contrôles (les « À vérifier » de chaque lot). Une vérification en échec retire **seulement les variables de ce lot** (retour arrière ci-dessus), jamais tout. Une **branche de sauvegarde Neon** (nom `sauvegarde-avant-rX-AAAAMMJJ`, par exemple `sauvegarde-avant-r2-20261125`) est créée juste avant R2, R3, R4 et R5, qui écrivent en base ou dans Discord. Le quota de déploiements de Vercel est de 100 par jour : aucun souci avec 5.

| Redéploiement | Contenu | Pourquoi ensemble | Contrôle avant de passer au suivant |
| --- | --- | --- | --- |
| **R0 : secrets et identifiants** (aucun effet visible) | `FORCE_RELOGIN_SECRET` ([§ Pour ChatGPT (a)](#pour-chatgpt)), `DISCORD_PHOTOS_CHANNEL_ID`, `GAMENIGHT_CRON_BASE_URL` (variable GitHub), variables `LEGAL_PUBLISHER`, `LEGAL_PUBLICATION_DIRECTOR`, `LEGAL_CONTACT_EMAIL`, `LEGAL_MIN_AGE` | Ce ne sont que des valeurs : rien ne change tant qu'aucun interrupteur ne les lit | La route de reconnexion répond 401 avec un faux secret (503 = non pris en compte) |
| **R1 : affichage seulement** | Lot A1 (7) + lot A2 (2) + `LEGAL_PAGES_ENABLED`, `SKIP_LINK_ENABLED`, `STEAM_NOW_PLAYING_ENABLED` | Aucune écriture en base ni dans Discord, l'ancien affichage revient en les retirant | Les « À vérifier » du lot A1 ; les 3 pages légales ; Tab sur une page ; « En jeu » sur `/potes` |
| **R2 : The Tower et profils** | Lot B (7) + lot C (10) | Mêmes prérequis (commandes enregistrées, catalogue importé, salon des preuves) ; B écrit dans Discord par la file, C est surtout de l'affichage | Les « À vérifier » des lots B puis C ; un défi complet de bout en bout avec un compte de test ; `TOWER_TEAM_DAILY_ENABLED` exige aussi la variable GitHub (lot B) |
| **R3 : soirées, équipes, tournois, mémoire du serveur, suppression de compte** | Lots D (8), E (8), F (7) + `ACCOUNT_DELETION_ENABLED` | Tous passent par l'interface du site ; D et E peuvent envoyer des MP par la file (déjà ouverte) ; F exige le lot A2 | Les « À vérifier » des lots D, E, F ; suppression testée **seulement** avec un compte de test dédié |
| **R4 : écritures Discord** | Lots G (10) et G2 (7) | Rôles, salons, signalement : c'est le seul groupe qui crée des ressources Discord ; prérequis P4 (plus de bot Administrateur) | Les « À vérifier » du lot G ; aucune erreur 403 dans les journaux ; rôles créés sans permission |
| **R5 : données, médias, surveillance** | Lot H (rétention en **simulation**, push, vocal) + lot I (`HOSTING_ALERT_ENABLED`) + `DISCORD_THREAD_CLEANUP_ENABLED` (simulation) | Tout ce qui se passe en arrière-plan ; tout démarre en simulation ; les appels cron-job.org de la section « Pour ChatGPT (b) » doivent exister | Un rapport de simulation lisible après 24 h ; le moniteur de `/api/cron/hosting-usage` répond 200 |

**Plus tard, après une semaine sans incident** : `RETENTION_CLEANUP_MODE=execute` et `DISCORD_THREAD_CLEANUP_MODE=execute` (une décision de Maxime à chaque fois), puis `DISCORD_THREAD_CLOSE_ON_END_ENABLED`.

**Ordre à respecter** : R0 → R1 → R2 → R3 → R4 → R5. Ne jamais sauter un contrôle. Si un redéploiement échoue (« Error » dans Vercel), ne rien changer d'autre : relire les journaux de build, puis revenir à la variable qui vient d'être posée.

---

## Pour ChatGPT

Étapes exactes, à faire dans cet ordre, **sans jamais écrire une valeur de secret dans le dépôt, un commentaire de PR ou une conversation** (la valeur reste dans Vercel et dans le coffre de mots de passe de Maxime). Production : `https://gamenight-zeyfro.vercel.app`.

### (a) Nouveau secret `FORCE_RELOGIN_SECRET` (route `POST /api/admin/force-relogin`)

Pourquoi : avant, cette route (déconnexion de tous les membres) s'ouvrait avec `CRON_SECRET`, partagé avec tous les jobs cron-job.org ; la fuite d'un seul job permettait de déconnecter tout le monde. Depuis la PR « secret dédié », **`CRON_SECRET` n'ouvre plus cette route** et, sans `FORCE_RELOGIN_SECRET`, elle répond **503 (désactivée)**. Le bouton « Forcer la reconnexion » de `/admin?tab=reglages` ne dépend pas de ce secret.

1. **Nom exact de la variable** : `FORCE_RELOGIN_SECRET`.
2. **Générer la valeur** (sur un poste de confiance, jamais dans une conversation) : `openssl rand -base64 48`. La valeur doit être **différente** de `CRON_SECRET`, `AUTH_SECRET` et de tout autre secret.
3. **Vercel → Project gamenight → Settings → Environment Variables → Add** : nom `FORCE_RELOGIN_SECRET`, valeur générée, environnement **Production uniquement** (pas Preview : la route est de toute façon bloquée sur Preview), marquer **Sensitive** si proposé.
4. **Redéployer la production** (Deployments → dernier déploiement de `main` → Redeploy) : une variable ajoutée n'agit qu'au déploiement suivant.
5. **Vérifier** (la commande ne doit RIEN déconnecter, donc ne la lancer qu'avec un faux secret) :
   - `curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Authorization: Bearer faux' https://gamenight-zeyfro.vercel.app/api/admin/force-relogin` → **401** (secret configuré, mauvais en-tête). Un **503** veut dire que la variable n'est pas prise en compte (pas redéployé, mauvais environnement ou mauvais nom).
   - Ne PAS tester avec le vrai secret : cela déconnecterait tous les membres.
6. **Ailleurs** : rien d'autre à changer (aucun script, workflow ni job cron-job.org n'appelle cette route ; vérifié dans le dépôt). Noter dans le journal ci-dessous la date, sans la valeur. **Rotation** : refaire les étapes 2 à 4 (la nouvelle valeur remplace l'ancienne) ; à faire si le secret a pu fuir.

### (a bis) Nouveau secret `HEALTH_CHECK_SECRET` (sonde `GET /api/health`)

Pourquoi : la sonde de santé s'ouvrait avec `CRON_SECRET`, partagé avec tous les jobs cron-job.org ; un outil de supervision muni de ce secret pouvait aussi déclencher les tâches métier `/api/cron/*`. Depuis la PR « secret dédié à la sonde », **`CRON_SECRET` n'ouvre plus `/api/health`** et, sans `HEALTH_CHECK_SECRET`, la sonde répond **503 (désactivée)**.

1. **Nom exact de la variable** : `HEALTH_CHECK_SECRET`.
2. **Générer la valeur** (sur un poste de confiance, jamais dans une conversation) : `openssl rand -base64 48`. La valeur doit être **différente** de `CRON_SECRET`, `AUTH_SECRET` et de tout autre secret.
3. **Vercel → Project gamenight → Settings → Environment Variables → Add** : nom `HEALTH_CHECK_SECRET`, valeur générée, environnement **Production uniquement**, marquer **Sensitive** si proposé.
4. **Redéployer la production** (Deployments → dernier déploiement de `main` → Redeploy) : une variable ajoutée n'agit qu'au déploiement suivant.
5. **Vérifier** : mauvais secret → **401** ; sans en-tête → **401** ; ancien `CRON_SECRET` → **401** ; bon secret → **200** `{"ok":true,"db":"ok"}` (**503** = variable absente, mauvais environnement ou pas redéployé).
6. **Ailleurs** : dans la tâche cron-job.org #4 (`/api/health`), remplacer l'en-tête par `Authorization: Bearer <HEALTH_CHECK_SECRET>` (jamais `CRON_SECRET`). **Rotation** : refaire les étapes 2 à 4, puis mettre à jour le moniteur.

### (b) Tâches cron-job.org (à créer ou à vérifier)

Le dépôt ne déclare **aucune** tâche planifiée dans `vercel.json` : tout le travail de fond (livraison des MP, rappels, clôtures) dépend de cron-job.org. Sans ces tâches : plus de MP, plus de rappels, plus de clôtures.

**Réglages communs à CHAQUE tâche**
- Adresse : `https://gamenight-zeyfro.vercel.app` + le chemin du tableau.
- En-tête de requête : `Authorization` = `Bearer ` suivi de la valeur de `CRON_SECRET` (la même que dans Vercel Production). Aucune autre en-tête. **Exception — tâche #4 `/api/health`** : en-tête `Authorization` = `Bearer ` suivi de la valeur de `HEALTH_CHECK_SECRET` (secret dédié, jamais `CRON_SECRET`), voir (a bis).
- Fuseau horaire de la tâche : **Europe/Paris**. Délai d'attente (timeout) : **30 s** (les routes longues répondent 202 et travaillent en arrière-plan, voir `docs/CRONS.md`).
- Notifications : **e-mail en cas d'échec** activé pour chaque tâche ; activer aussi « désactivation automatique après échecs » seulement si on veut être prévenu avant, jamais en silence.
- Réponse attendue : **200** ou **202**. **401** = mauvais secret. **503** = `CRON_SECRET` absent de Vercel (ou Preview) — ou `HEALTH_CHECK_SECRET` absent pour `/api/health`. Une route dont l'interrupteur est éteint n'est pas une erreur : elle répond sans rien faire (à constater au premier appel manuel avec « Tester l'exécution »).
- Après création : cliquer **Tester l'exécution** sur chaque tâche et lire le statut ; puis provoquer UN échec volontaire (mauvais secret sur une tâche de test) pour vérifier que l'e-mail arrive.

**Tâches à créer** (méthode GET sauf indication). « Documenté » = cadence écrite dans le dépôt ; « Proposition » = à confirmer par Maxime.

| # | Chemin | Horaire (Europe/Paris) | Source de la cadence | Indispensable |
|---|---|---|---|---|
| 1 | `/api/cron/notification-executor` | toutes les minutes | Proposition (livraison des MP et éditions différées, retries ; `docs/RUNBOOK.md` § 175) | **Oui** |
| 2 | `/api/cron/reminders` | toutes les 5 minutes | Proposition (rappels de soirée à la minute près, clôture des projets) | **Oui** |
| 3 | `/api/cron/close-sessions` | toutes les 5 minutes | Proposition | **Oui** |
| 4 | `/api/health` | toutes les 5 minutes, **e-mail à Maxime en cas d'échec** | Proposition (alerte de panne, réveil de la base : `docs/audit/02-bot-cron-sauvegarde.md`) ; en-tête `Bearer <HEALTH_CHECK_SECRET>` (secret dédié, voir (a bis)) | **Oui** |
| 5 | `/api/cron/hosting-usage` | 1 fois par jour à 08:00 | Proposition (lot I, `HOSTING_ALERT_ENABLED` ; répond 503 `alert` au-delà de 70 % : l'e-mail d'échec sert d'alerte) | Si lot I allumé |
| 6 | `/api/cron/monthly-tasks` | 1 fois par jour à 03:00 | Documenté (« un seul cron quotidien », commentaire de la route) | Oui |
| 7 | `/api/cron/refresh-discord-profiles` | toutes les heures | Documenté (commentaire de la route : « externe toutes les heures ») | Oui |
| 8 | `/api/cron/steam-library-sync` | toutes les 15 minutes | Documenté (`docs/CAPACITE.md` : « toutes les 10 à 15 minutes ») | Si Steam utilisé |
| 9 | `/api/cron/steam-library-full-sync` | toutes les 2 heures | Documenté (« recommandé : toutes les ~2 h », commentaire de la route) | Si Steam utilisé |
| 10 | `/api/cron/community-guild-sync` | toutes les 15 minutes | Proposition | Si multi-serveurs |
| 11 | `/api/cron/discord-thread-cleanup` | toutes les 15 minutes | Proposition (dry-run tant que `DISCORD_THREAD_CLEANUP_MODE` ≠ `execute`) | Si nettoyage allumé |
| 12 | `/api/cron/retention-cleanup` | 1 fois par jour à 04:00 | Proposition (dry-run tant que `RETENTION_CLEANUP_MODE` ≠ `execute`) | Si rétention allumée |
| 13 | `/api/cron/free-game-discord` | toutes les 6 heures | Proposition | Si jeux gratuits allumés |
| 14 | `/api/cron/booster-sync` | toutes les 30 minutes | Documenté (`docs/BOOSTERS_NITRO.md`) | Si `DISCORD_BOOSTERS_ENABLED` |
| 15 | `/api/cron/tower-steam-autovalidate` | toutes les 10 minutes | Proposition (une tentative n'est pas relue avant 10 minutes : `docs/TOWER_STEAM_AUTOVALIDATE.md`) ; GET ou POST | Si défis Steam allumés |
| 16 | `/api/cron/tournament-teams` | toutes les 15 minutes | Proposition | Si `TOURNAMENT_TEAMS_ENABLED` |
| 17 | `/api/cron/team-applications` | toutes les heures | Proposition | Si `TEAM_RECRUITERS_ENABLED` |
| 18 | `/api/cron/team-captain-handover` | 1 fois par jour à 05:00 | Proposition (simulation tant que le mode n'est pas `execute`) | Si passation allumée |
| 19 | `/api/cron/tower-team-daily` | **18:05 Europe/Paris** (jamais avant 18:00 : la route refuse de toute façon avant) | Décision du 17/11/2026 ; déjà assuré par le workflow GitHub `tower-team-daily.yml` (créneaux 16 h et 17 h UTC, garde « heure ≥ 18 ») : **ne créer cette tâche que si on abandonne le workflow**, jamais les deux sans le savoir (le second appel du soir est sans effet : clé `team-<jour>`) | Si `TOWER_TEAM_DAILY_ENABLED` |

**Backfill (décision du 24/11/2026, lecture du code)** : `game-news` (POST seulement) = **1 fois par jour à 05:30** (10 appels Steam publics, alimente « Actu gaming ») ; `steam-store` (POST seulement) = **1 fois par semaine, dimanche 04:30** ; `igdb-coop` = **supprimer la tâche quotidienne** (jusqu'à 4 minutes de base réveillée à chaque passage), à lancer à la main après un gros ajout de jeux ; `seed-reconcile` = **supprimer la tâche quotidienne** (jusqu'à 240 secondes de requêtes ; rejoue `backfillXp`, désormais limité aux lacunes historiques, #603), à lancer à la main après un déploiement qui ajoute des badges, tags, superlatifs ou messages. `game-news` et `steam-store` n'acceptent que **POST** : une tâche en GET reçoit 405. Jamais `/api/admin/force-relogin` (manuel, secret dédié du (a)).

Ancienne procédure R2 (lots B et C) [archivée](archive/PROMPT_R2_CHATGPT.md).

**Défi de 18 h (workflow GitHub)** : variables d'Actions `GAMENIGHT_CRON_BASE_URL` = `https://gamenight-zeyfro.vercel.app` (origine seule) et `TOWER_TEAM_DAILY_ENABLED` = `true` (à poser en dernier, après le redéploiement), secret d'Actions `CRON_SECRET` (même valeur que Vercel) ; aucun bouton « Run workflow ».

**Contrôle de planification (à refaire après création)** : lister les 18 ou 19 tâches ; vérifier que chacune porte l'en-tête `Authorization`, le fuseau Europe/Paris et l'e-mail d'échec ; déclencher chacune à la main ; le lendemain du changement d'heure (29/03/2027 et 31/10/2027), vérifier qu'une seule ligne `team-<jour>` existe pour le défi de 18 h.

### (c) Ordre des prochains lots d'interrupteurs

Les interrupteurs du relevé du 27/11 sont déjà allumés ; l'ordre ci-dessous vaut pour les variables qui restent à poser. Les plafonds anti-abus (#569 XP de présence, #583 temps Steam, #584 XP de tournoi, #585 XP de vote, #586 créations par jour) n'ont **aucun interrupteur** et agissent dès le déploiement de `main`. Leurs valeurs sont à faire valider par Maxime (voir `AUDIT_FINAL.md`). Ordre à suivre, un lot à la fois (règles du début du document) :

| Ordre | Lot | Variables (Production) | Branche Neon avant | Tâches cron-job.org à créer en même temps (numéros du tableau (b)) |
| --- | --- | --- | --- | --- |
| 0 | Prérequis P1 à P6 | aucune | non | #1 à #4 (exécuteur, rappels, clôtures, `/api/health` avec `HEALTH_CHECK_SECRET`, (a bis)) |
| 1 | A1 | 7 variables, affichage seulement | non | — |
| 2 | A2 | `COMMUNITY_ADMIN_ENABLED` (+ `HOME_V2_ENABLED` facultatif) | non | — |
| 3 | B (The Tower) | 7 variables, dont `TOWER_STEAM_AUTOVALIDATE_ENABLED` (plafond de 2 h par jour actif) et `TOWER_TEAM_DAILY_ENABLED` (variable GitHub aussi) | **oui** | #15 ; #19 seulement si le workflow GitHub est abandonné |
| 4 | C, D | 10 et 8 variables | non | — |
| 5 | E (équipes, tournois) | 8 variables | **oui** | #16, #17, #18 selon les variables allumées |
| 6 | F | 7 variables | non | #13 si les jeux gratuits sont allumés |
| 7 | G, G2 (écritures Discord) | 10 variables, puis 7 commandes | **oui** | #14 si `DISCORD_BOOSTERS_ENABLED` |
| 8 | H (rétention, Web Push, présence vocale, CSP) | une décision par ligne | **oui** | #12 pour la rétention (simulation d'abord) |
| 9 | I (alerte d'hébergement) | `HOSTING_ALERT_ENABLED` | non | #5 |

Avant de commencer, relever le quota Vercel (100 déploiements par jour en offre gratuite) : chaque « Redeploy » en consomme un ; un lot = un seul Redeploy. Après chaque lot, remplir la ligne du journal ci-dessous, sans valeur de secret.

## Journal des allumages (à remplir par ChatGPT)

| Lot | Date et heure | Branche de sauvegarde | Vérifications OK | Retour arrière fait ? |
| --- | --- | --- | --- | --- |
| A1 | 24/11/2026 (relevé 27/11) | — | ☐ `ADMIN_DASHBOARD_V2_ENABLED` allumé, contrôle non fait | |
| A2 | | — | ☐ | |
| B | 23–25/11/2026 (relevé 27/11) | | ☐ 7 flags allumés, contrôles réels non faits | |
| C | 23–24/11/2026 (relevé 27/11) | — | ☐ 10 flags allumés, contrôles réels non faits | |
| D | | — | ☐ | |
| E | | | ☐ | |
| F | | — | ☐ | |
| G | 23–24/11/2026 (relevé 27/11) | | ☐ 5 flags allumés, contrôles réels non faits | |
| G2 | | — | ☐ | |
| H | | | ☐ | |
| I | | — | ☐ | |


### Tests réels Discord C002 — 25 novembre 2026

Compte `Melah<3` (Régulars) dans `#🤖・commandes-bot`. **Sous-tests verts observés** : `/aide`, `/tower defi`, `/tower progression`, `/tower classement`, `/profil` et `/boost` ont répondu en privé et en français. Le bouton « Déposer ma preuve » a ouvert le formulaire avec les champs lien, code/description et consentement de partage ; formulaire fermé sans envoi.

**État C002 : ✅ Fait.** Les quatre commandes prévues répondent en privé et en français ; `/tower defi` attribue une épreuve et le formulaire de preuve s’ouvre avec ses champs attendus. Le défi de test reste attribué à Melah ; aucune preuve n’a été soumise. Essai fonctionnel consigné sans exiger trois jours d’ancienneté ni archive de capture.

### Preuve complémentaire C009 — contrôle Discord du 25 novembre 2026

Compte `!!ZeyFro`, serveur The Tower. En lecture seule, dans Paramètres du serveur → Rôles → Permissions, le bouton « Administrateur » est désactivé pour chacun des quatre grades : Régulars, Irregular, Ranker et High Ranker. Aucun réglage n’a été modifié. Cette observation complète la preuve existante de C009 ; elle ne valide pas C056, dont la procédure exige aussi l’inventaire des rôles et le contrôle de Gérer les rôles, Gérer les salons, Gérer les messages, Exclure et Bannir.


### Essai ciblé C059 — 25 novembre 2026

Avec Melah<3 (Régulars) dans `#🤖・commandes-bot`, `/aide`, `/profil`, `/boost`, `/tower defi`, `/tower progression` et `/tower classement` ont répondu en privé et en français. Le formulaire « Déposer ma preuve » s'est ouvert et a montré les champs lien, code/description et consentement. Il a été fermé sans envoi. Aucun défi n'a été réalisé, aucune preuve/vote n'a été soumis ; le parcours C059 reste partiel. Les captures ne sont pas conservées dans le dépôt.

### Essai réel C045 — 25 novembre 2026

Melah (Régulars), qui a indiqué être nouvelle dans The Tower, voit « Classement The Tower — S3 · 2026 » et `/tower defi` lui attribue « Le défi de patience raisonnée ». L'accès tardif à la saison courante fonctionne. Le défi reste un test ; aucune preuve n’a été déposée.

### Audit cron-job.org — 25 novembre 2026, lecture seule

La liste des tâches montre **17 cronjobs activés et 0 désactivé** ; le tableau de bord affichait 17 réussites et 0 échec au dernier passage. Ce constat ne valide ni la méthode HTTP ni les alertes e-mail, qui demandent l'ouverture du détail des tâches.

| Tâche | Observé dans la liste | Attendu selon la section (b) | Verdict |
| --- | --- | --- | --- |
| Backfill IGDB Coop | Absente des 17 tâches | Tâche quotidienne supprimée | Conforme à la liste |
| Seed reconcile | Présente, succès le 25/11 à 02:30, prochain passage le 26/11 à 02:30 | Supprimer la tâche quotidienne | À corriger |
| Actus jeux | Succès le 25/11 à 02:15, prochain passage le 26/11 à 02:15 | Tous les jours à 05:30, POST | Horaire à corriger ; méthode non vérifiée |
| Backfill Steam Store | Succès le 25/11 à 02:00, prochain passage le 26/11 à 02:00 | Dimanche à 04:30, POST | Fréquence et horaire à corriger ; méthode non vérifiée |
| Notifications Discord | Dernier passage 14:15, prochain 14:30 | Toutes les 5 minutes, e-mail en cas d'échec | Fréquence à corriger ; e-mail non vérifié |
| Rappels | Dernier passage 14:15, prochain 14:30 | Toutes les 5 minutes, e-mail en cas d'échec | Fréquence à corriger ; e-mail non vérifié |
| Clôture sessions | Dernier passage 14:15, prochain 14:30 | Toutes les 5 minutes, e-mail en cas d'échec | Fréquence à corriger ; e-mail non vérifié |

Aucune tâche n'a été modifiée, déclenchée ni supprimée pendant cet audit. Le détail d'édition peut exposer l'en-tête d'authentification : la lecture de cet écran a été refusée par le contrôle automatique. Il faut reprendre les réglages sans afficher ni recopier ce secret, avec une sauvegarde Neon préalable aux changements de fréquence qui déclencheraient des écritures.

### Contrôle du workflow de défi quotidien — 25 novembre 2026

Le run GitHub Actions `Tower team daily challenge` n° `45518287188` (25/11 à 00:27 UTC) a échoué avant l'appel HTTP : le secret `CRON_SECRET` est absent de l'environnement de ce workflow. La tâche cron-job.org « Défi d'équipe 18 h » est active, a réussi le 24/11 à 18:05 et annonce son prochain passage le 25/11 à 18:05. Décider quel ordonnanceur conserver selon la section (b), puis vérifier une seule attribution quotidienne. Aucun secret n'a été lu ni modifié.

### Contrôle de la file Discord — 25 novembre 2026, lecture seule

La requête « Doublons d'envoi » de `PROCEDURES_PREUVES.md` retourne **9 targetSlot** (au lieu de 0). Trois groupes ont plusieurs lignes `SEND/SENT` : deux sessions datées du 23/09 et un tournoi daté du 12 au 14/10. Ces anciennes lignes n'ont pas d'identifiant de message Discord enregistré : elles ne prouvent pas, seules, plusieurs messages réellement visibles. Le test récent « créer → éditer → participer » de C003 reste nécessaire.

La file contient **215 livraisons FAILED** au total (139 envois salon, 5 éditions salon, 71 MP). Depuis le 23/11, 10 nouveaux échecs : 8 invitations « Jouer maintenant » classées `resolver:not_configured` lorsque `DISCORD_BOT_INSTANT_SESSION_INVITE_ENABLED` n'est pas actif, 1 MP indisponible et 1 cible Discord introuvable. Le code enfile ces invitations même si l'option d'envoi est désactivée, puis le résolveur les marque FAILED ; il faut vérifier l'intention du produit et la configuration avant de qualifier ce point de bug. Aucune livraison n'a été relancée ni modifiée.

## Variable ajoutée le 23/12/2026 (rien n'est allumé)

**Fenêtre « Les nouveautés » (V01)** : `WHATS_NEW_WINDOW_ENABLED`, **éteinte par défaut**, allumée seulement si la valeur vaut exactement `true` et si la V6 l'est aussi (`V6_ENABLED` et `NEW_DESIGN_ENABLED`). Voir `isWhatsNewWindowEnabled` dans `src/lib/app-updates.ts`.

- Éteinte : aucun changement à l'écran, aucune lecture de plus.
- Allumée : la fenêtre présente la dernière mise à jour de l'app, une fois par appareil, puis reste accessible dans « Plus » et depuis l'accueil. Affichage seul : aucune écriture en base, aucun message Discord, sans migration.
- **Date du lancement** : poser `WHATS_NEW_LAUNCH_DATE` (`AAAA-MM-JJ`, le jour du vrai lancement, jour de Paris) en même temps que l'interrupteur, puis redéployer. Absente ou mal écrite : la mise à jour du lancement n'est publiée nulle part. La variable n'est pas un secret.
- Avant d'allumer : poser cette date et allumer d'abord les fonctions à annoncer (`TCG_ENABLED`, `MISSIONS_ENABLED`, `SHOP_ROTATION_ENABLED`, `SEASON_PASS_ENABLED`, `IDEA_BOX_ENABLED`) : une fonction éteinte n'a pas de carte.
- Ordre de fusion : #1032 (`/pass`) et #1034 (`/idees`) d'abord, sinon ces deux cartes mèneraient à une page introuvable une fois leurs interrupteurs allumés.
- À vérifier : la fenêtre s'ouvre une fois, ne revient pas après rechargement, et chaque carte mène à une page ouverte.
- Retour arrière : supprimer la variable et redéployer.

Détail et ajout d'une mise à jour : [NOUVEAUTES.md](NOUVEAUTES.md). Les lignes `WHATS_NEW_WINDOW_ENABLED=` et `WHATS_NEW_LAUNCH_DATE=` restent à ajouter dans `.env.example` ; la variable rejoindra alors l'inventaire ci-dessus, qui n'accepte que les variables présentes dans ce fichier.

## Variable ajoutée le 24/12/2026 (rien n’est allumé)

**Rayons par grade (V08)** : `GRADE_SHELVES_ENABLED`, **éteinte par défaut**, allumée seulement si la valeur vaut exactement `true`. Voir `isGradeShelvesEnabled` dans `src/lib/shop/grade-shelves.ts`.

- Éteinte : boutique inchangée. Allumée : titres et couleurs dès Bronze, auras Argent, polices et effets Or, thèmes Platine ; l’achat d’un rayon fermé est refusé avant tout débit, ce qui est déjà acquis reste portable. Sans migration.
- Répartition choisie par Maxime (25/12) : [RAYONS_PAR_GRADE.md](RAYONS_PAR_GRADE.md).
- À vérifier : cadenas sur les rayons au-dessus de son grade, aucun bouton « Acheter » dedans.
- Retour arrière : supprimer la variable et redéployer. Aucune donnée à défaire.

La ligne `GRADE_SHELVES_ENABLED=` reste à ajouter dans `.env.example`.

## Variables ajoutées le 30/11/2026

**Synchro du grade Irregular depuis Discord (C008)** : `TOWER_IRREGULAR_DISCORD_ROLE_ID` (vide par défaut, identifiant non secret du rôle « Irregular » de The Tower : Paramètres du serveur → Rôles → clic droit sur Irregular → Copier l'identifiant). Le cron `/api/cron/booster-sync` (toutes les 30 minutes, déjà actif) lit les rôles de chaque membre actif et tient le grade à jour : rôle présent = grade Irregular (source Discord), rôle retiré = grade Discord retiré ; les attributions de `/admin/tower-irregular` restent prioritaires et ne sont jamais retirées. **Vide** : repli sur le seul rôle non géré nommé exactement « Irregular » (aucun ou plusieurs homonymes = aucune synchro). Exige aussi `TOWER_CHALLENGES_ENABLED`, `TOWER_IRREGULAR_GRANTS_ENABLED`, `DISCORD_BOOSTERS_ENABLED` et le jeton du bot (déjà en place). Aucune écriture Discord, sans migration. Ne pas publier la valeur dans `.env.example`.

## Variables ajoutées le 29/11/2026 (documentation seulement, rien n'est allumé)

**Récompenses de saison (C050, [#660](https://github.com/ZeyFro/gamenight/pull/660), à fusionner avant tout allumage)** : quatre variables, toutes **éteintes ou vides par défaut**. Aucune ne s'allume sans l'accord écrit de Maxime ; l'annonce Discord part seulement sur approbation de Maxime.

| Variable | Valeur par défaut | Rôle |
| --- | --- | --- |
| `TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED` | éteint (valeur exacte `true` pour allumer) | autorise l'annonce du palmarès, après approbation |
| `TOWER_SEASON_AWARDS_APPROVER_DISCORD_ID` | vide | identifiant Discord de la personne qui approuve l'annonce (Maxime) |
| `TOWER_DISCORD_HALL_OF_FAME_CHANNEL_ID` | vide | salon de l'annonce du Hall of Fame |
| `TOWER_SEASON_CHAMPION_ROLE_ID` | vide | rôle cosmétique « Champion de saison » (sans permission) |

Ne pas publier de valeur de serveur dans `.env.example`.

**Relais forum des annonces de joueurs (D3, [#639](https://github.com/ZeyFro/gamenight/pull/639))** : `PLAYER_CLASSIFIED_FORUM_RELAY_ENABLED` ne peut être allumé **qu'après la fusion de #639** ET une **vérification propre du profil masqué** (un profil masqué n'est jamais relayé sur le forum). La permission « Gérer les fils » doit aussi être accordée avant ([PERMISSIONS_BOTS.md](PERMISSIONS_BOTS.md)). Avant ces deux conditions : éteint.


### Recette technique A23 — 2 décembre 2026 (lecture seule)

Vercel Production, déploiement `dpl_ChX4MEo2JxTZVzomYDTRiPCVmkS1`, relevé ChatGPT du 02/12 à 22:57 Paris. Trois exécutions naturelles de `GET /api/cron/tower-steam-autovalidate` : 22:30:50 (37 ms), 22:40:34 (771 ms), 22:50:33 (55 ms). Les trois journaux de fin indiquent `enabled:true`, `checked:0`, `failed:0`, sans erreur « Transaction not found ». Le contrôle demandé pour A23 après #663 est satisfait ; il ne valide pas le traitement d'un défi mesurable (C079), absent de ces passages. Aucun cron déclenché manuellement, aucune écriture de recette en Production.


### Recette technique A25 et contrôle complémentaire S07 — 2 décembre 2026

A25 : le [journal opérateur du 30/11](journal/2026-11-30-operateur.md) consigne la suppression réelle des six anciens fils, chacun identifié par SQL et nom UI, avec confirmation individuelle. Le 02/12, contrôle Neon SELECT par préfixe : cmx2a0kh, cmx29yr0, cmx29wxd, cmx24ifu, cmx0z0ll n'ont aucun SessionDiscordSpace ; cmwuswnq possède exactement un espace courant avec le threadId que le journal dit avoir préservé. Ce contrôle confirme l'état applicatif, pas un nouvel inventaire Discord. La suppression des fils ciblés est prouvée par le journal de l'opération réelle. B05 reste ouvert : le cycle futur de suppression automatique n'est pas prouvé par ce nettoyage historique.

S07 : comparaison sans divulgation de l'URL de test du diff du commit 9952f525 : deux hôtes de forme Neon, aucun ne correspond aux six endpoints actuels du projet GameNight, même après normalisation du suffixe pooler et comparaison du préfixe d'endpoint. Aucun secret extrait ni imprimé. Ce contrôle ne prouve pas l'absence de secrets nouveaux depuis l'audit du 30/11 ; S07 reste non vert, gitleaks non exécuté.

### Bug S10 — décalage de version Next.js sur une Server Action (4 décembre 2026)

Cause (logs Vercel, ChatGPT) : un formulaire resté ouvert dans le navigateur avant un redeploy référence un identifiant de Server Action devenu obsolète ; le rejeu manuel a réussi juste après. Comportement documenté de Next.js App Router (chaque déploiement change l'identifiant de ses Server Actions, au plus tard tous les 14 jours même sans changement de code) : `src/components/DeleteAccountForm.tsx` affiche désormais un message dédié et ne retente jamais la suppression automatiquement (`src/lib/server-action-skew.ts`).

Vercel propose « Skew Protection » (en-tête `x-deployment-id` et détection serveur) : d'après la documentation Vercel, elle est liée aux « Rolling Releases », qui exigent un plan **Pro ou Enterprise** (CLAUDE.md et ce document situent ce projet sur Vercel **Hobby**, notamment pour la rétention des journaux à 1 h). Elle n'est donc pas disponible gratuitement ici : le correctif applicatif (message clair + pas de nouvelle tentative automatique) est le filet de sécurité réel, pas une activation d'interrupteur.

## Échanges de cartes entre amis (T04, T05) : rien n'est allumé

`CARD_TRADES_ENABLED`, **éteint par défaut**, allumé seulement si la valeur vaut exactement `true`. Voir `isCardTradesActive` dans `src/lib/tcg/config.ts`.

- Éteint : ni page ni onglet, aucune offre lue ni proposée, aucun doublon engagé, et la mission « Réaliser un échange » n'est plus tirée. Retirer un ami ne touche pas la table des offres.
- Allumé : `/cartes/echanges` (offres, « Ça colle », blocage, signalement) et `/admin/echanges` (signalements, administrateurs seulement).
- Dépendances : `TCG_ENABLED` et `POTES_FRIENDS_ENABLED`, et la V6 pour l'écran (`V6_ENABLED` et `NEW_DESIGN_ENABLED`).
- Migration : `20261224100000_card_trades`, additive. **Attendre son run vert avant d'allumer**, et avant tout export ou toute suppression de compte : ces deux fonctions lisent toutes les tables du plan, interrupteur allumé ou non, comme pour les autres lots. Aucun cron.
- Retour arrière : supprimer la variable et redéployer ; offres et cartes restent en base. Pour retirer les tables, revenir d'abord au code précédent, puis lancer `prisma/rollbacks/20261224100000_card_trades.sql`.

Détail : [CARTES_ECHANGES.md](CARTES_ECHANGES.md). La ligne `CARD_TRADES_ENABLED=` reste à ajouter dans `.env.example` ; la variable rejoindra alors l'inventaire ci-dessus, qui n'accepte que les variables présentes dans ce fichier.

## Compléments des cartes (T04, T05) : rien n'est allumé

Deux interrupteurs, **éteints par défaut**, allumés seulement si la valeur vaut exactement `true`. Tous deux demandent `TCG_ENABLED` et la V6 (`V6_ENABLED` et `NEW_DESIGN_ENABLED`). Aucune migration, aucune écriture, aucun cron.

- `CARD_EXTRAS_ENABLED` : page `/cartes/calendrier` (onglet « À venir ») et jauge de recyclage dans l'atelier. Éteint : ni page, ni onglet, ni jauge.
- `CARD_PITY_ENABLED` : compteur des boosters ouverts depuis la dernière Légendaire, Mythique ou Sommet, sous les boosters. Éteint : rien n'est lu ni affiché. **Aucune chance de tirage ne change, allumé ou non.**
- Retour arrière : supprimer la variable et redéployer.

Détail : [CARTES_COMPLEMENTS.md](CARTES_COMPLEMENTS.md). Les lignes `CARD_EXTRAS_ENABLED=` et `CARD_PITY_ENABLED=` restent à ajouter dans `.env.example`.

### Le spectacle — 25 décembre 2026 (T07, V06)

`BOOSTER_SPECTACLE_ENABLED` (acte du Sommet et case « Animation » des boosters) et `APP_THEMES_ENABLED` (packs de thème, barre d'XP, animations de victoire ; exige `NEW_DESIGN_ENABLED`) : éteints par défaut, sans migration. Détail : [SPECTACLE.md](SPECTACLE.md). Pièces à valider une par une par Maxime avant allumage.

## Variable ajoutée le 25/12/2026 (rien n'est allumé)

**Carte d'amitié et titres en duo (R09)** : `FRIEND_CARD_ENABLED`, **éteinte par défaut**, allumée seulement si la valeur vaut exactement `true`. Exige `POTES_FRIENDS_ENABLED=true` ; les titres en duo demandent aussi `PROFILE_CUSTOMIZATION_ENABLED=true`. Sans migration ni message Discord. Détail : [CARTE_AMITIE.md](CARTE_AMITIE.md). La ligne `FRIEND_CARD_ENABLED=` reste à ajouter dans `.env.example`.

### Mini-jeux J01 — 24 décembre 2026

`MINI_GAMES_ENABLED` (éteint) : pages `/mini-jeux`, quiz du jour et duel de cartes, lien sur `/tower`. Migration `20261224120000_mini_games` à appliquer (verte) avant d'allumer. Le duel exige aussi `TCG_ENABLED` et des cartes actives. Détail : [MINI_JEUX.md](MINI_JEUX.md).

## 25/12 : salle des trophées et statut du moment (V05)

`PROFILE_HIGHLIGHTS_ENABLED` (éteint ; rôle web ; exige `V6_ENABLED` ; migration `20261224140000_profile_status`). Détail : [SALLE_TROPHEES_STATUT.md](SALLE_TROPHEES_STATUT.md).

### Partie détectée en vocal (R03) — 24 décembre 2026
- `VOICE_PARTY_ENABLED` : exactement `true`, ÉTEINT par défaut ; demande aussi `VOICE_PRESENCE_ENABLED=true` et le worker vocal. Affichage seul (aucune collecte, écriture, XP ni migration en plus). Détail : [PARTIE_VOCALE.md](PARTIE_VOCALE.md).

### Fenêtre « Partager mon activité Steam » (R06, 27/12)

`STEAM_SHARE_PROMPT_ENABLED` : exactement `true`, ÉTEINT par défaut (éteint = site identique). Exige `STEAM_API_KEY` (sans elle, rien n'est montré) et la migration `20261227100000_steam_share_prompt` (retour arrière : `prisma/rollbacks/20261227100000_steam_share_prompt.sql`).

Allumé (depuis le 28/12, décision de Maxime : partage **actif par défaut**) : la tâche `steam-library-sync` allume d'office le partage de chaque membre actif qui a lié Steam (`enableSteamShareByDefault`), sans attendre sa visite ; à sa prochaine visite de l'accueil ou du profil, il voit une fois la fenêtre « Ton activité Steam est partagée ». Compte lié et pas encore passé par la tâche : le partage s'allume à l'ouverture de la fenêtre. « Ne pas partager », ou couper le partage dans le profil, est définitif : il ne se rallume plus tout seul. Fermer la fenêtre laisse le partage actif. Profil Steam privé : la fenêtre explique comment le rendre public.

Le texte suit les autres interrupteurs : l'XP n'est annoncée qu'avec `STEAM_PLAY_XP_ENABLED` (et pour les membres actifs d'une communauté), les défis Tower validés seuls qu'avec `TOWER_CHALLENGES_ENABLED` et `TOWER_STEAM_AUTOVALIDATE_ENABLED`, le « jeu en cours » qu'avec `STEAM_NOW_PLAYING_ENABLED`. Ces effets dépendent aussi des tâches planifiées Steam ([CRONS.md](CRONS.md)). Ligne à ajouter à `.env.example` : `STEAM_SHARE_PROMPT_ENABLED=`.

## Recette 29/12 — six constats V6 (sans allumage)

Compte !!ZeyFro, Production sur gamenight-zeyfro.vercel.app. A49, A51, A52, A53, A58 : lecture et navigation observées sur ordinateur et émulation à largeur CSS effective 390 (hauteur 844, client 367, aucun débordement horizontal du document). Voir les preuves dans ETAT_VERT.md. Aucun changement de variable, achat, écriture métier ou annonce Discord ; cartes toujours masquées sur l'accueil. Les nouveautés datées du 28/12 sont rouvertes depuis Plus. V01 annonce publique, V05 téléphone réel et seuils d'animation réels, achat A54 restent distincts.

A50 : lecture seule des droits acquis du compte propriétaire The Tower, Orage et Singularité EARNED actives depuis le 24/12, personnalisations visibles dans À moi ; aucune écriture. Titre #1323 constaté en Production sur 7ec10911. V05 : six liens clavier vérifiés, téléphone et seuil réel GIF en attente.
