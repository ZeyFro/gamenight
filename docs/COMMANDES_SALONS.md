# Commandes Discord et salons : recensement des restrictions

> Relevé en lecture seule (04/12/2026, base `origin/main` f91d96bd) pour la décision « commandes partout » de Maxime, à prendre après le récap de Melah. Aucun comportement ni aucune variable n'est modifié par ce document.

**Constat** : une seule famille de commandes impose un salon, `/tower` (et ses boutons). Toutes les autres commandes répondent dans n'importe quel salon du serveur : leur gestionnaire ne lit pas `channel_id`. Le reste n'est que de l'orientation par du texte.

## Restrictions imposées

| Commande | Salon(s) autorisé(s) | Variable qui le règle | Valeur absente ou invalide | Réponse hors salon | Code | Test |
|---|---|---|---|---|---|---|
| `/tower` (`defi`, `progression`, `classement`, `vote`, `equipe`) | #⚡・épreuves, plus #🤖・commandes-bot si la seconde variable est valide | `TOWER_DISCORD_CHANNEL_ID` (épreuves, toujours autorisé) ; `TOWER_DISCORD_COMMANDS_CHANNEL_ID` (second salon, optionnel) | Seconde variable absente, non numérique ou égale à la première : épreuves seulement. Première absente : aucun salon autorisé, tout est refusé | Éphémère (drapeau 64, aucune mention) : « Utilise cette commande dans le salon #⚡・épreuves. » ; avec le second salon : « Utilise cette commande dans #⚡・épreuves ou dans #🤖・commandes-bot. » | `src/lib/discord-tower-challenges.ts:210-226` (liste et message), `:237` (refus), `:37` (réponse éphémère) | `discord-tower-challenges.test.ts:392-435` (sans variable, avec variable, variable invalide, preuve toujours vérifiée contre épreuves) |
| Boutons `gn:tower:*` (réclamer, vote, preuve, doute, scrutin de saison) | Mêmes salons que `/tower` | Mêmes variables | Idem | Aucune réponse lisible : HTTP 400 nu (le client Discord n'affiche rien d'utile) | `src/lib/discord-tower-challenges.ts:236` | `discord-tower-challenges.test.ts:105-112` (contexte incorrect, dont salon : 400) |
| `/tower`, boutons : serveur | Serveur `TOWER_DISCORD_GUILD_ID` seulement | `TOWER_DISCORD_GUILD_ID` | Variable absente : tout refusé (400) | HTTP 400 nu | `src/lib/discord-tower-challenges.ts:236` | idem, ligne 106 |
| Preuve Tower (lien de message) | Salon #⚡・épreuves seulement, même soumise depuis commandes-bot | `TOWER_DISCORD_CHANNEL_ID` | Sans variable, aucun lien valable | Éphémère : « Colle le lien d'un message Discord posté dans <#salon des épreuves> … » | `src/lib/discord-tower-challenges.ts:62-71`, `:257` | `discord-tower-challenges.test.ts:158`, `:431-435` |
| Boutons du panneau d'accueil `gn:welcome:*` | Salon d'accueil seulement (#bienvenue) | `TOWER_DISCORD_WELCOME_CHANNEL_ID` (+ `TOWER_DISCORD_GUILD_ID`, `TOWER_ONBOARDING_PANEL_ENABLED`) | Absente : tout refusé | HTTP 400 nu ; panneau éteint : « Ce panneau n'est pas encore activé. » (éphémère via `reply`) | `src/lib/discord-interactions.ts:165-175` ; publication : `src/lib/tower-onboarding-panel.ts:33-37` | `tower-onboarding-panel.test.ts` (publication) ; aucun test du refus de salon côté clic |

## Commandes sans restriction de salon

Aucune vérification de `channel_id` dans le gestionnaire ; la commande répond où elle est tapée. Seules les garde-fous de serveur (communauté active, membre actif) et les interrupteurs d'activation s'appliquent (réponse « en attente d'activation » ou « fermé », éphémère).

| Commande | Gestionnaire (routage dans `src/lib/discord-interactions.ts`) | Restriction de salon | Test de salon |
|---|---|---|---|
| `/aide`, `/profil`, `/boost` | `discord-community-commands.ts` (routage `:134`) | aucune | aucun |
| `/role` | `discord-role-command.ts` (`:150`) | aucune | aucun |
| `/soiree` | `discord-session-commands.ts` (`:145`) | aucune | aucun |
| `/tournoi` | `discord-tournament-commands.ts` (`:140`) | aucune | aucun |
| `/joueurs` | `discord-player-commands.ts` (`:156`) | aucune | aucun |
| `/equipe` | `discord-team-command.ts` (`:269`) | aucune | aucun |
| `/projet` | `discord-project-command.ts` (`:273`) | aucune | aucun |
| `/gamenight setup` | `discord-interactions.ts` (`:279`) | aucune (réservé à la modération, droit « Gérer le serveur ») | aucun |
| `/tower-admin` | `discord-tower-admin.ts:80-90` | aucune de salon ; serveur `TOWER_DISCORD_GUILD_ID` et droit « Gérer le serveur » | aucun |
| « Signaler » (clic droit sur un message) | `discord-report-command.ts` (`:123`) | aucune pour l'invocation. `DISCORD_REPORT_STAFF_CHANNEL_ID` est le salon où le ticket staff est posté, pas un salon d'invocation | `discord-report-command.test.ts` |

## Endroits qui orientent vers un salon sans l'imposer

| Lieu | Texte ou comportement | Code | Test |
|---|---|---|---|
| `/aide` (en-tête) | « Ces commandes se tapent dans le salon 🤖・commandes-bot du serveur (ou dans le fil privé d'une soirée), sauf `/tower` : les défis se jouent dans le salon ⚡・épreuves. » | `src/lib/discord-community-commands.ts:73` | `discord-community-commands.test.ts:63-65` |
| `/aide` (ligne `/tower`) | « … dans le salon ⚡・épreuves. » (ne mentionne pas commandes-bot, alors que le code l'autorise quand `TOWER_DISCORD_COMMANDS_CHANNEL_ID` est posée : texte et code divergent) | `src/lib/discord-community-commands.ts:79` | `discord-community-commands.test.ts:63-65` (vérifie seulement la présence des deux salons) |
| Page `/guide` | « Pour interroger le bot (jeux, soirées, profil…), utilise les commandes dans le salon Discord 🤖・commandes-bot. » | `src/app/guide/page.tsx:72` | `src/app/accueil-mineurs.test.tsx:38-42` (exige le nom du salon, aucun lien) |
| Page `/bienvenue` (parcours d'accueil) | Lien « salon des commandes » construit vers `TOWER_DISCORD_COMMANDS_CHANNEL_ID` pour la communauté du serveur Tower ; sans variable, pas de lien | `src/lib/onboarding-commands-link.ts:12-23`, `src/app/bienvenue/page.tsx:19-43` | `onboarding-commands-link.test.ts` |
| Messages de salons à publier (docs) | Chaque salon renvoie vers #commandes-bot pour les commandes ; section dédiée « 🤖 commandes-bot » (13 commandes en deux messages) | `docs/MESSAGES_SALONS.md:31,42,59,97,132` | aucun |
| Plan de salons The Tower | Définition du salon #⚡・épreuves dans le gabarit de serveur | `src/lib/tower-discord-layout.json:128` | aucun |
| Documentation de la variable | Salon des commandes Tower | `docs/ALLUMAGES.md:74` et `:168` | `src/lib/claude-md-switches.test.ts` (existence dans `.env.example`) |

## Ce qu'il faudrait toucher pour lever chaque restriction (sans le faire)

- `/tower` et ses boutons : supprimer le test de salon (`discord-tower-challenges.ts:236-237`) ou lui faire accepter tout salon du serveur, ainsi que `towerAllowedChannelIds` / `towerWrongChannelMessage` (`:210-226`) ; adapter les tests `discord-tower-challenges.test.ts:392-435` et `:105-112`. Les preuves resteraient liées au salon des épreuves (`:62-71`, `:257`) : à garder ou non, c'est une autre décision. Solution sans code : poser `TOWER_DISCORD_COMMANDS_CHANNEL_ID` pour ajouter #commandes-bot (déjà prévu), et corriger la ligne `/tower` de `/aide` (`discord-community-commands.ts:79`) et son test.
- Boutons du panneau d'accueil : ne sont pas des commandes ; les lever exigerait de retirer le test `discord-interactions.ts:170` (salon) (déconseillé, ce panneau n'est publié que dans #bienvenue).
- `/aide`, `/profil`, `/boost`, `/role`, `/soiree`, `/tournoi`, `/joueurs`, `/equipe`, `/projet`, `/gamenight setup`, `/tower-admin`, « Signaler » : rien à lever, déjà utilisables dans tout salon. Pour « commandes partout » il ne reste que le texte : `discord-community-commands.ts:73` (+ test `:63-65`), `src/app/guide/page.tsx:72` (+ `accueil-mineurs.test.tsx:38-42`), `docs/MESSAGES_SALONS.md`, et le lien d'accueil si on le retire (`onboarding-commands-link.ts`, `bienvenue/page.tsx`).
- Côté Discord (hors code) : les permissions « Utiliser les commandes d'application » par salon, réglées dans le serveur, peuvent aussi limiter les commandes ; ce relevé ne les couvre pas.
