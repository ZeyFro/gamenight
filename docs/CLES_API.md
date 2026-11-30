# Clés d’API nécessaires aux rangs importés (C102)

Les clés se configurent uniquement dans l’environnement Production de Vercel, comme variables sensibles. Ne les coller ni dans GitHub, ni dans un ticket, ni dans une conversation. Les tests CI utilisent des réponses simulées.

| Variable | Fournisseur | Usage | Obtention |
| --- | --- | --- | --- |
| `RIOT_LOL_API_KEY` | Riot Games | Résolution du Riot ID et rang League of Legends. | Portail développeur Riot : clé provisoire de développement pour prototyper ; pour servir des joueurs en Production, enregistrer le produit puis demander une clé de Production. Les clés provisoires expirent après 24 h. |
| `RIOT_TFT_API_KEY` | Riot Games | Rang Teamfight Tactics. Riot exige l’enregistrement séparé de produits/API de jeu. | Enregistrer le produit TFT correspondant dans le portail, puis obtenir sa clé appropriée. |
| `RIOT_VALORANT_API_KEY` | Riot Games | Rang VALORANT lorsque le compte figure dans les classements Riot disponibles. Les clés personnelles ne sont pas proposées pour VALORANT ; seule une clé de Production demandée via un produit enregistré peut convenir. | Enregistrer le produit et demander l’accès Production au portail Riot. |
| `RIOT_RSO_CLIENT_ID` | Riot Games | Identifiant de client OAuth Riot Sign On, requis pour l’opt-in VALORANT. | Riot doit d’abord approuver l’application et activer RSO. |
| `RIOT_RSO_CLIENT_SECRET` | Riot Games | Secret serveur du client OAuth RSO, si Riot délivre le flux client secret. | Riot doit d’abord approuver l’application et activer RSO. |
| `FACEIT_API_KEY` | FACEIT | Recherche du profil FACEIT et rang CS2. Clé serveur uniquement, transmise par GameNight au serveur FACEIT. | Créer/ouvrir une application dans FACEIT Developer Portal → API Keys → créer une clé serveur. |
| `HYPIXEL_API_KEY` | Hypixel | Lecture du rang du joueur Hypixel après résolution de son pseudo Minecraft en UUID. | Hypixel Developer Dashboard → créer une application et récupérer sa clé API. |
| `STEAM_API_KEY` | Steam | Niveau public du profil Steam, présenté comme niveau Steam et non comme rang compétitif. Cette variable existe déjà et sert à d’autres fonctionnalités. | Steam Web API Key, depuis Steam Community → compte → Web API Key. |

`GAME_RANK_IMPORT_ENABLED` est un interrupteur séparé, sans secret, et doit rester absent ou vide jusqu’à une validation d’allumage. La route cron exige aussi le `CRON_SECRET` déjà utilisé par les tâches de fond. Riot `RIOT_PLATFORM_REGION` et `RIOT_ROUTING_REGION` sont des paramètres facultatifs sans secret ; valeurs par défaut : `euw1` et `europe`.

## Portée et repli

- Le Riot ID, le pseudo FACEIT et le pseudo Hypixel sont déclarés par le membre. L’import public ne prouve pas la propriété du compte. Si la clé manque, le compte ne se résout pas ou l’API est indisponible, l’import n’écrase pas le rang précédent ; le niveau de jeu déclaratif reste disponible.
- Faceit et Hypixel dépendent des clés dédiées. Les API imposent leurs quotas ; l’import est un cron à cadence modérée, jamais une requête à chaque affichage de profil.
- Steam fournit ici le niveau du profil Steam, pas un rang compétitif par jeu. PlayStation et Xbox restent déclaratifs.
- VALORANT est bloqué tant que l’application n’a pas l’approbation Riot de Production et Riot Sign On : la politique VALORANT exige le consentement explicite du joueur avant de partager ses données personnelles. Ne pas activer le rang VALORANT avec un Riot ID simplement saisi dans le profil.
- La documentation Riot distingue les clés personnelles des clés de production : une clé de développement expire quotidiennement et une clé personnelle ne doit pas servir un produit public. Voir la demande ci-dessous avant toute ouverture publique.

## Demande de clé Riot de Production — brouillon pour Maxime

**Objet : Demande de clé Riot Games de Production pour GameNight**

Bonjour,

Je souhaite demander une clé API Riot Games de Production pour GameNight, une application communautaire gratuite destinée aux joueurs francophones. GameNight aide les membres d’un serveur Discord à trouver des partenaires de jeu et à afficher, s’ils le souhaitent, leur rang public League of Legends et Teamfight Tactics à côté de leurs informations de joueur.

Les membres saisissent volontairement leur Riot ID dans leur profil. GameNight utilise les API publiques Riot Account, League of Legends et Teamfight Tactics pour récupérer les rangs publics et les afficher avec leur source et leur date de mise à jour. Les données ne servent ni à classer les membres entre eux ni à modifier leur compte Riot. En cas d’indisponibilité ou de refus de l’API, GameNight conserve l’information déclarative du membre. Aucune clé Riot n’est exposée au navigateur. L’intégration VALORANT sera ajoutée seulement après approbation de Riot et mise en place du parcours RSO d’opt-in.

Site : https://gamenight-zeyfro.vercel.app

Nous pouvons fournir une démonstration du parcours, notre politique de confidentialité et les détails complémentaires demandés dans le formulaire d’enregistrement.

Cordialement,
Maxime — responsable de GameNight

**À compléter par Maxime avant envoi :** URL de politique de confidentialité validée, nom public/contact de l’éditeur, régions visées et URL de démonstration du parcours. Cette lettre n’a pas été envoyée.

Le dossier de préparation associé est [`docs/cles-api/riot-production/`](cles-api/riot-production/README.md). Il ne contient et ne doit contenir aucune clé : la clé obtenue doit être ajoutée uniquement comme variable sensible de Production dans Vercel, quand l’accès Riot sera approuvé.

Documentation officielle consultée le 30/11/2026 : [Riot Developer Portal](https://developer.riotgames.com/docs/portal), [Riot VALORANT / RSO](https://developer.riotgames.com/docs/valorant), [FACEIT API Keys](https://docs.faceit.com/getting-started/authentication/api-keys/), [Hypixel Public API](https://api.hypixel.net/), [Steam IPlayerService](https://partner.steamgames.com/doc/webapi/iplayerservice).
