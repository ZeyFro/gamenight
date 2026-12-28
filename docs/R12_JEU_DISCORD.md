# R12 : compter le jeu affiché sur Discord (étude et décisions)

Étude du **28/12/2026** sur `main` au commit `b6633d1a`, **mise à jour le même jour avec les décisions de Maxime**. Le code des lots 1 à 4 est dans la branche `claude/r12-presence-discord` (PR Draft), tout éteint. **Jamais essayé sur le vrai Discord.** L'allumage est décrit dans `docs/ALLUMAGES.md` sur cette branche.

## En bref

- Faisable sur le serveur maison seulement : connexion permanente du bot avec l'intent privilégié « présences ».
- Discord donne ce que la personne **affiche**, pas ce qu'elle joue : n'importe quel programme local peut afficher n'importe quel jeu. C'est moins fiable que Steam.
- « Jamais deux fois la même heure » : union de périodes de temps, pas addition de deux compteurs.
- R12 rouvre une part de **C101** (bot permanent) : validé par Maxime.

## Décisions de Maxime (28/12/2026)

- **Tous les jeux comptent**, pas seulement ceux absents de Steam. Jamais deux fois la même heure.
- **Même plafond que Steam : 6 h par jour en commun.** Pas de plafond Discord à 2 h ; la valeur reste facile à changer (`DISCORD_PLAY_DAILY_CAP_MINUTES`).
- **Jeu inconnu** : enregistré sans XP, un admin peut le reconnaître.
- **Les parties en vocal sont dans la première version**, même sans soirée créée.
- **Accord séparé** dans le profil, éteint par défaut. Jamais le son.

### Règles du vocal

| Situation | Effet |
| --- | --- |
| Même salon, même jeu, 2 joueurs ou plus, 15 minutes | Une **partie** : affinité et mission « avec des potes » |
| Jeux joués à la suite | Une seule **soirée vocale**, avec début et fin de chaque jeu |
| Deux groupes sur deux jeux | Deux parties |
| Chacun son jeu | XP solo et souvenir « en vocal ensemble » ; sans XP en plus, ni affinité, ni mission |
| Vocal sans jeu | Rien (0 XP) |

Pas de bonus « soirée validée ».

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

La présence ne donne pas l'identifiant Steam. **Retenu** : rapprocher le nom affiché du catalogue GameNight (sans casse, accents ni ponctuation). Un seul jeu de même nom = reconnu ; sinon le nom attend un admin (`/admin/jeux-discord`) : le relier à un jeu (l'XP compte à partir de là, rien de rétroactif) ou l'écarter. File limitée à 500 noms.

La liste publique `GET /applications/detectable` (25 894 applications au 28/12, dont environ 20 300 avec un identifiant Steam) reste une piste pour durcir : elle n'est pas documentée par Discord et n'est pas utilisée.

## Ce qui n'est pas détectable

- **Invisible ou hors ligne** : Discord n'envoie aucune activité.
- **Partage d'activité coupé** (globalement ou pour le serveur), ou Discord fermé.
- **Switch** et la plupart des consoles : aucune activité envoyée, sauf liaison de compte proposée par Discord pour certaines (PlayStation, Xbox).
- **Téléphone** : le plus souvent rien (seuls les jeux qui intègrent Discord).
- **Jeu que Discord ne reconnaît pas** et qui n'a pas été ajouté à la main dans Discord.
- **Salon AFK** : pas de partie. **Sourdine et micro** : non regardés (jamais le son).
- **Bot arrêté** (redémarrage, coupure) : temps perdu, sans rattrapage.

Ces points viennent de la documentation Discord et de son aide ; **aucun n'a été observé ici**.

## Consentement et retrait

- `User.discordPlayEnabled`, distinct du partage Steam, éteint par défaut, dans `/profil/parametres`.
- Le bot **reçoit** les présences et états vocaux de tout le serveur : ceux des personnes sans accord sont jetés à la réception. Des activités, seul le **nom des jeux** (`type` 0) est lu : ni statut personnalisé, ni musique, ni détails, ni statut en ligne.
- Retrait : suivi arrêté en 60 secondes au plus, écritures refusées aussitôt, périodes et soirées vocales effacées. L'XP gagnée reste.
- **Relire les textes officiels de Discord avant d'allumer** (la politique développeur était inaccessible d'ici).

## Données gardées

| Donnée | Contenu | Durée |
| --- | --- | --- |
| `DiscordPlayInterval` | communauté, joueur, jeu, début, fin | 30 jours |
| `DiscordVoiceEntry` / `Member` | communauté, jeu (ou aucun), début, fin, membres | 1 an |
| `PartyMissionClaim` | partie déjà comptée (joueur, jour, jeu) | 30 jours |
| `SteamPlayDay` | périodes Steam et Discord du jour | 30 jours |
| `DiscordGameName` | noms de jeux (aucun joueur) | sans limite |

Ni salon vocal, ni son, ni statut. Les soirées vocales disent qui a joué avec qui : c'est la donnée la plus sensible.

## Plafond commun et « jamais deux fois la même heure »

Un seul compteur (`SteamPlayDay`), un seul motif `STEAM_PLAY`, le même `sourceId` `<jour>:h<k>` : barème, plafond de 6 heures (90 XP) et plafond glissant communs.

```
minutes payables = min(Steam relevé, écart playtime_forever) + min(Discord hors périodes Steam, plafond Discord)
```

Une période déjà vue par Steam n'est jamais recomptée, même si Steam ne l'a pas encore confirmée (choix prudent). Une journée à cheval sur minuit (Paris) est coupée en deux. Un même jeu affiché sans interruption n'est compté que 4 heures (par source : alterner Steam et Discord ne dépasse pas le plafond de 6 heures).

Chaque communauté a son compteur et son XP : un serveur ne crédite que ce qui est vu chez lui, à un membre actif.

## Triche

Faux jeu affiché par un petit programme local : **facile et indétectable**. Jeu laissé ouvert : 4 h d'affilée au plus. Avec le plafond commun, le gain maximal est celui de Steam (90 XP par jour et par communauté) ; baisser `DISCORD_PLAY_DAILY_CAP_MINUTES` le réduit.

## Choix faits à la mise en œuvre (à confirmer)

- Les heures Discord comptent comme les heures Steam pour la guerre des factions.
- La mission « jouer N minutes » et le booster du jour ne sont pas alimentés par Discord.
- Nouvelle soirée vocale après 30 minutes sans partie commune.
- Conservation : 30 jours et 1 an (tableau ci-dessus).

## Non vérifié

- Rien essayé sur le vrai Discord : contenu réel des présences selon le jeu et la plateforme, à observer avec 2 comptes consentants et 1 témoin.
- Politique développeur Discord non relue à la source. Seuil des 10 000 utilisateurs non relevé (très loin pour un serveur d'amis).

## Sources (consultées le 28/12/2026)

- [Gateway : intents, limites](https://docs.discord.com/developers/events/gateway) · [événements de présence](https://docs.discord.com/developers/events/gateway-events)
- [Revue des intents privilégiés](https://github.com/discord/discord-api-docs/blob/main/developers/gateway/getting-started-with-privileged-intent-review.mdx)
- [Statut d'activité (aide Discord)](https://support.discord.com/hc/en-us/articles/7931156448919)
- [Politique développeur](https://support-dev.discord.com/hc/en-us/articles/8563934450327-Discord-Developer-Policy)
- [Liste des applications détectables](https://discord.com/api/v10/applications/detectable) (non documentée)
