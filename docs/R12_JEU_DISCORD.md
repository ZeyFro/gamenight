# R12 : compter le jeu affiché sur Discord (étude)

Étude du **28/12/2026**, sur `main` au commit `b6633d1a`. **Aucun code, aucune migration, aucun interrupteur, aucune connexion à Discord.** Les noms proposés plus bas n'existent pas encore.

## En bref

- **Faisable**, sur le serveur maison seulement : il faut une connexion permanente du bot avec l'intent privilégié « présences ».
- Discord donne ce que la personne **affiche**, pas ce qu'elle joue : n'importe quel programme local peut afficher n'importe quel jeu. C'est **moins fiable que Steam**.
- Le plafond commun et « jamais deux fois la même heure » se règlent en comptant une **union de périodes de temps**, pas en additionnant deux compteurs.
- R12 reprend une partie de **C101** (bot permanent, 🚫 hors cahier « après le serveur maison ») : c'est à Maxime de le rouvrir.

## Ce qui existe

- **XP Steam** (`src/lib/steam-play-xp.ts`, éteint par défaut) : le cron `steam-library-sync` relève environ toutes les 15 minutes le jeu en cours, crédite le temps écoulé (20 minutes au plus par relevé, 4 heures au plus d'affilée), le recoupe avec `playtime_forever`, et paie par heure complète : 20 XP pour les heures 1 à 3, 10 XP pour les heures 4 à 6. Compteur `SteamPlayDay` par communauté, joueur et jour de Paris ; gain `STEAM_PLAY`, `sourceId` = `<jour>:h<k>`, unique dans le journal d'XP. Le bonus « partie détectée » (R02) s'ajoute à part.
- **Partage Steam (R06)** : `User.steamPlayXpEnabled`, éteint par défaut, couvre toute lecture Steam en arrière-plan.
- **`docker/voice-worker`** : malgré son nom, l'image contient toute l'application (`deploy/compose.yaml` l'utilise pour `app`). La collecte vocale démarre depuis `src/instrumentation.ts`, hors Vercel seulement. Elle ouvre une connexion Gateway **par soirée suivie**, avec les intents `GUILDS` et `GUILD_VOICE_STATES`, et seulement pendant la soirée. R03 n'a jamais été essayé sur le vrai Discord.

## Faisabilité côté Discord

### Intent « Guild Presences »

- Nécessaire pour recevoir `PRESENCE_UPDATE` et les présences de `GUILD_CREATE`. Aucune autre voie : l'API REST et les commandes ne donnent pas le jeu affiché.
- **Privilégié** : à activer dans le portail développeur (page Bot). Tant que l'application est vue par **moins de 10 000 utilisateurs**, l'interrupteur du portail suffit. Au-delà, demande d'accès sous 90 jours, à renouveler chaque année (règle en vigueur depuis le 10/06/2026).
- Demander un intent non activé ferme la connexion (code `4014`). Le collecteur actuel traite ce code comme fatal : il faut **activer le portail avant**, et ne demander l'intent que si R12 est allumé, sinon le vocal tombe avec.
- `GUILD_MEMBERS` et `MESSAGE_CONTENT` ne sont pas nécessaires.
- 1 000 `IDENTIFY` par 24 heures au plus : sans conséquence avec une seule connexion qui se reprend (`RESUME`).

### Ce que le bot voit

Chaque activité a un `type` (0 = joue), un `name`, parfois un `application_id` et des `timestamps`. Il ne voit **rien** si la personne est hors ligne ou invisible, a coupé le partage d'activité (globalement ou pour ce serveur), ou joue là où Discord ne détecte rien (application fermée, console non reliée, mobile le plus souvent).

### Reconnaître un jeu

La présence ne donne pas l'identifiant Steam. La liste publique `GET /applications/detectable` relie un `application_id` à ses identifiants de boutiques. Relevé du 28/12 : 25 894 applications, dont environ 20 300 avec un identifiant Steam ; 541 en ont plusieurs, et aucun identifiant Steam n'appartient à deux applications. Ce point d'accès **n'est pas documenté** par Discord : en garder une copie locale et fermer par défaut (jeu inconnu = non compté).

Règle proposée : ne compter que les activités de `type` 0 dont l'`application_id` figure dans la liste. Jamais le seul `name`, jamais un statut personnalisé, un stream ou de la musique.

## Consentement et retrait

- Réglage **distinct** du partage Steam, éteint par défaut, dans `/profil/parametres` (colonne proposée `User.discordPlayXpEnabled`, avec la date de l'accord ; migration additive). Accepter Steam n'accepte pas Discord.
- Texte à l'écran avant d'accepter : « GameNight lit le jeu que Discord affiche, sur les serveurs GameNight où tu es membre, toute la journée, pour te donner de l'XP. » Et ce qui est gardé, combien de temps, comment arrêter.
- Le bot **reçoit** les présences de tous les membres du serveur : celles des personnes qui n'ont pas accepté sont jetées à la réception, sans écriture, sans journal, sans cache.
- Retrait immédiat (au plus au relevé suivant) : plus de comptage, et effacement des périodes Discord gardées. Proposé : l'XP déjà gagnée reste.
- Perte de la qualité de membre, `/confidentialite` à compléter, export et suppression de compte à couvrir.
- Règles Discord : données utilisées seulement pour la fonction annoncée, pas de profilage, suppression sur demande. **Relire les textes officiels avant d'allumer** (la page était inaccessible d'ici ; résumé tiré de sources secondaires).

## Données gardées

Par communauté, joueur et jour de Paris, comme `SteamPlayDay` :

- les périodes comptées (début et fin en minutes UTC, fusionnées), avec leur source `steam` ou `discord` ;
- le dernier `application_id` compté et l'heure du dernier relevé ;
- les heures déjà payées (déjà là).

Ni statut en ligne, ni plateforme, ni nom d'activité libre, ni historique de présence, ni rien affiché aux autres. Purge à **30 jours**, comme le compteur Steam.

## Plafond commun et « jamais deux fois la même heure »

### Une seule source de paiement

Un seul compteur, celui de `SteamPlayDay` (élargi, pas de seconde table), un seul motif `STEAM_PLAY` et le même `sourceId` `<jour>:h<k>`. Conséquences sans rien ajouter : barème et plafond de 6 heures (90 XP) **communs**, plafond glissant de 8 gains par 24 heures commun, et une heure de rang `k` payée une seule fois par le journal. Le motif garde son nom : la guerre des factions le lit déjà.

### Dédoublonner le temps, pas les heures payées

Chaque source ajoute des périodes :

- **S** (Steam) : `[relevé − crédit, relevé]`, comme le crédit actuel ;
- **D** (Discord) : le temps observé entre deux relevés du bot (5 minutes proposé), même jeu, 0 si le trou dépasse deux relevés. L'heure de début annoncée par l'activité est ignorée : rien de rétroactif.

Minutes payables :

```
min(|S|, écart Steam playtime_forever)  +  min(|D sans S|, plafond Discord)
```

`|D sans S|` = la durée Discord qui ne recouvre aucune période Steam. Jouer à un jeu avec les deux sources actives donne une seule fois le temps. Deux activités en même temps, ou deux appareils : une seule période. Le total payable ne dépasse jamais la durée de l'union `S ∪ D`, qui ne fait que croître ; comme `paidHours` ne redescend jamais, le nombre d'heures payées ne dépasse jamais celui de l'union : **le même temps n'est pas payé deux fois**, même si les deux sources arrivent dans le désordre. Les écritures des deux sources passent sous le même verrou de ligne (`FOR UPDATE`) qu'aujourd'hui.

Les minutes UTC évitent les erreurs aux jours de 23 et 25 heures ; une période à cheval sur minuit (Paris) est coupée en deux. Le plafond de 4 heures d'affilée s'applique à l'union, pour qu'alterner les sources ne le contourne pas.

Exemple, avec une période Discord admise à compter : Steam voit 20 h 00 à 21 h 30 (et Steam le confirme), Discord 20 h 10 à 22 h 00. Union : 2 heures, donc 2 heures payées, pas 3 h 20.

La mission « jouer N minutes » ne compte que les minutes **nouvellement** couvertes.

### Par communauté

Comme pour Steam aujourd'hui, **chaque communauté a son compteur et son XP** : « jamais deux fois » s'entend à l'intérieur d'une communauté. Proposé pour Discord : une communauté n'est créditée que d'une présence **vue sur son propre serveur** (`Community.discordGuildId`), et seulement si le joueur y est membre actif. Cela respecte le partage coupé serveur par serveur. Une personne sur deux serveurs est vue deux fois et créditée une fois dans chacun.

## Triche

| Triche | Possible ? | Parade proposée |
| --- | --- | --- |
| Faux jeu affiché par un petit programme local (Rich Presence), avec l'identifiant d'un vrai jeu | **Oui, facilement** ; indétectable par le bot | Plafond propre à Discord (2 h par jour, dans les 6 h communes) |
| Jeu laissé ouvert, personne devant | Oui | 4 h d'affilée au plus ; statut « absent » non compté (contournable) |
| Contourner le contrôle `playtime_forever` de Steam en comptant le même jeu par Discord | Oui sans règle | Si le joueur partage Steam et que le jeu a un identifiant Steam, ignorer Discord pour ce jeu |
| Couper le partage Steam pour n'utiliser que Discord | Oui | Le plafond de 2 h borne le gain |
| Plusieurs appareils ou plusieurs activités | Sans effet | Union de périodes |
| Second compte Discord | Comme aujourd'hui | Membres invités seulement |

Aucune parade ne rend la présence fiable. Le plafond bas est la seule vraie protection : au pire 40 XP par jour et par communauté.

## Coût et exploitation

- **Argent** : rien. L'intent est gratuit et aucune dépendance n'est nécessaire.
- **Serveur** : une connexion WebSocket permanente, l'état en mémoire des seuls joueurs consentants, une écriture par joueur en jeu et par communauté toutes les 5 minutes. Négligeable à l'échelle actuelle (non mesuré).
- **Disponibilité** : serveur éteint, redémarrage ou coupure = minutes perdues, sans rattrapage. À écrire dans le profil.
- **Connexion** : une seule connexion partagée avec le vocal est préférable (les intents s'ajoutent), mais oblige à revoir un collecteur aujourd'hui attaché à une soirée. Une seconde connexion séparée est plus simple et plus sûre pour R03 ; c'est ce que je recommande pour commencer.
- **Une seule instance** doit collecter (bail en base, comme pour le vocal).
- Le serveur maison doit être en service avec l'application qui fait foi ; Vercel ne peut pas tenir cette connexion.

## Décisions à prendre par Maxime

| # | Question | Recommandation |
| --- | --- | --- |
| 1 | Fait-on R12, et rouvre-t-on cette part de C101 ? | Seulement après le serveur maison en service et l'XP Steam observée en vrai |
| 2 | Discord compte-t-il pour tous les jeux, ou seulement ceux que Steam ne peut pas voir ? | Seulement ceux-là : jeu sans identifiant Steam, ou joueur sans partage Steam |
| 3 | Plafond propre à Discord | 2 h par jour, dans les 6 h communes |
| 4 | Plusieurs serveurs : chacun crédité ? | Oui, seulement pour ce qui est vu chez lui |
| 5 | Ces heures comptent-elles pour la guerre des factions, les missions et le booster du jour ? | Missions et booster oui, factions non au début (gain non vérifiable) |
| 6 | « Partie détectée » avec Discord ? | Pas en première version |
| 7 | Au retrait : garder l'XP gagnée ? | Oui |
| 8 | Valeur d'une heure Discord | Le barème Steam, pour n'avoir qu'un compteur |

La recommandation 5 « factions non » demande de distinguer la source dans le gain : un `sourceId` commun ne le permet pas seul. La source d'une heure se lirait dans les périodes du compteur ; sinon, garder les factions identiques aux deux sources.

## Découpage et estimation

Temps d'un agent de code, tests et CI compris, hors relectures et attentes. Ordres de grandeur, non mesurés.

| Lot | Contenu | Temps agent | Gestes humains |
| --- | --- | --- | --- |
| 1 | Compteur en périodes : colonne(s) additive(s), calcul pur de l'union, XP Steam inchangée à l'identique | 1 à 2 h | Revue de la migration |
| 2 | Consentement, retrait, profil, confidentialité, export et suppression | environ 1 h | Valider le texte |
| 3 | Liste des jeux détectables (copie, correspondance Steam, échec fermé) | 30 à 60 min | — |
| 4 | Collecteur de présences (intent 256, filtre à la réception, relevé, bail, arrêt propre), éteint (`DISCORD_PLAY_XP_ENABLED` proposé), Gateway simulée seulement | 2 à 3 h | — |
| 5 | Essai réel | préparation 30 min | Activer l'intent au portail, allumer, 2 comptes consentants + 1 témoin, une semaine d'observation |

Le lot 1 se relit seul : avec Discord éteint, les gains Steam doivent rester les mêmes (tests actuels verts sans les modifier). La purge et le plan de suppression existants doivent suivre.

## Non vérifié

- Rien essayé sur le vrai Discord ni sur une Gateway : contenu réel des présences (dont `application_id` selon le jeu et la plateforme) à observer au lot 5.
- Politique développeur Discord non relue à la source.
- Nombre d'utilisateurs vus par le bot (seuil des 10 000) non relevé ; très loin pour un serveur d'amis.

## Sources (consultées le 28/12/2026)

- [Gateway : intents, limites](https://docs.discord.com/developers/events/gateway) · [événements de présence](https://docs.discord.com/developers/events/gateway-events)
- [Revue des intents privilégiés](https://github.com/discord/discord-api-docs/blob/main/developers/gateway/getting-started-with-privileged-intent-review.mdx)
- [Statut d'activité (aide Discord)](https://support.discord.com/hc/en-us/articles/7931156448919)
- [Politique développeur](https://support-dev.discord.com/hc/en-us/articles/8563934450327-Discord-Developer-Policy)
- [Liste des applications détectables](https://discord.com/api/v10/applications/detectable) (non documentée)
