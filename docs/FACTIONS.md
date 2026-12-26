# Guerre des factions (S02)

Les factions sont les familles. Chaque mois, elles s'affrontent sur ce que leurs membres font déjà : rien de nouveau à remplir. Écran V6 `/factions`, ouvert par un lien en haut de la page des familles (`/equipes`), sans entrée de menu. Interrupteur `FACTION_WAR_ENABLED`, éteint par défaut (exige aussi `V6_ENABLED`, `NEW_DESIGN_ENABLED` et les familles ouvertes sur le serveur). Tout le barème est dans `src/lib/faction-war/rules.ts`.

## Durée

Une guerre = **un mois civil, heure de Paris**. Les saisons de la Tour commencent toutes un 1er du mois : S1 contient 4 guerres, S2 et S3 en contiennent 3, l'été 2. Elles s'enchaînent sans pause.

La toute première compte **à partir de son ouverture** (premier passage de la route planifiée), même en cours de mois : les changements de famille antérieurs sont inconnus.

## Barème

| Action | Points | Donnée existante |
|---|---|---|
| Mission du jour terminée | 10 | `MissionAssignment` DAILY |
| Mission de la semaine terminée | 20 | `MissionAssignment` WEEKLY |
| Soirée validée | 25 | `XpEvent` `SESSION_VALIDATED_BONUS` |
| Étage gagné dans la Tour | 10 | défis solo et de famille validés, `rewardedAt` |
| Heure de jeu Steam comptée | 5 | `XpEvent` `STEAM_PLAY`, sans le bonus de partie détectée |

- **50 points par joueur et par jour** au plus (jour de Paris).
- On compte les actions, jamais le montant d'XP : série, carte ou boost Discord ne donnent aucun avantage.
- Steam ne compte que pour qui partage son activité. Une source éteinte n'est pas affichée.

## Score et vainqueur

**Score = moyenne des points des membres qui comptent.** Un membre compte à partir de 50 points : en dessous, il ne pèse ni en bien ni en mal, un inactif ne coûte rien.

**Un nouveau membre compte tout de suite** (décision de Maxime) : ce qu'il gagne dès son arrivée entre dans le score. Ce qu'il a gagné avant d'entrer ne compte pas pour la famille.

**Départ** : ses points restent à la famille où il les a gagnés, dans le total ET dans le diviseur (et il compte toujours dans le minimum de 2). Un aller-retour ne le compte qu'une fois. Exclu du serveur ou compte supprimé : il sort des deux.

| Cas | Règle |
|---|---|
| Famille d'une personne | Il faut **2 membres qui comptent** pour être classée. Seul, on garde ses paliers |
| Plus de deux familles | Toutes sont classées ; la corde oppose les deux premières. Pas de tirage au sort ni d'exempté |
| Une seule famille en lice | Pas de vainqueur |
| Égalité exacte | Victoire partagée |
| Membre sans famille | Ses actions ne comptent pas. Dès qu'il entre dans une famille, les suivantes comptent |
| Changement de famille | Chaque action reste au camp où elle a été gagnée. Le plafond du jour suit le joueur : aucun double compte |
| Famille dissoute ou vide avant la fin du mois | Retirée du classement. Ses anciens membres gardent leurs paliers |
| Famille dissoute entre la fin du mois et la clôture | Elle garde sa place et sa victoire |
| Membre parti ou exclu du serveur | Ne compte plus, même pour les points déjà gagnés |

**Limites sans délai d'entrée** : un compte neuf, ou un membre qui passe chez une rivale, marque 50 points en une journée et fait baisser sa moyenne pour le reste du mois, même reparti ; un ami peut de la même façon faire atteindre le minimum de 2 à un membre seul. Seuls freins existants : être membre du serveur Discord, 7 jours d'attente après un départ de famille avant d'en rejoindre une autre, et le recrutement fermé ou sur candidature (rien ne permet d'expulser un membre).

**Limite connue** : dans une moyenne, un membre à 60 points baisse le score d'une famille à 300. L'éviter en ne retenant que les meilleurs rendrait l'avantage au nombre. Les récompenses de chacun ne dépendent donc que de ses propres points.

### Simulation

Mois de 30 jours, vraies règles, 1 000 tirages à graine fixe. À relancer : `FACTION_SIMULATION=1 npx vitest run src/lib/faction-war/rules.test.ts`.

| 10 membres contre 3 | Les 10 gagnent | Les 3 gagnent | Pas de vainqueur | Les 10 gagneraient au simple total |
|---|---|---|---|---|
| Même assiduité | 49 % | 51 % | 0 % | 100 % |
| Même assiduité, 70 % de membres actifs | 40 % | 39 % | 21 % | 100 % |
| 10 occasionnels contre 3 réguliers | 0 % | 100 % | 0 % | 87 % |

La grande famille garde un avantage : elle a plus de chances de réunir ses 2 membres actifs.

## Récompenses

| Palier | Points du mois |
|---|---|
| Engagé | 50 |
| Combattant | 200 |
| Pilier | 500 |
| Légende du camp | 900 |

Bonus du camp gagnant : la distinction **Vainqueur**, pour chaque membre qui a 50 points dans cette famille.

**Aucun XP, booster ni objet.** Les actions rapportent déjà leur XP : en redonner paierait deux fois et contournerait les plafonds. Ces distinctions se voient sur `/factions` ; elles ne s'équipent pas sur le profil (chaque titre de profil est validé par Maxime). Perdre ou s'absenter ne retire rien.

## Clôture

`GET /api/cron/faction-war` (`CRON_SECRET`, voir [CRONS.md](CRONS.md)) clôt les guerres finies depuis une heure, puis ouvre celle du mois. **Aucun déclencheur n'est créé : sans lui, aucune guerre ne s'ouvre.** Cadence conseillée : une fois par jour, après 1 h.

- Classement figé, distinctions et fin de guerre dans une seule transaction, ligne de la guerre verrouillée, clé unique par membre et par guerre : rejouable et sans doublon.
- Un passage manqué est rattrapé au suivant. Un mois entier sans passage n'a pas de guerre.
- Un membre parti du serveur ne reçoit rien. Aucun message Discord.

## Données et vie privée

Les contributions se recalculent à chaque lecture. Trois tables seulement :
- `FactionWar` : dates et classement figé, sans aucun joueur ;
- `FactionWarDeparture` : qui a quitté quelle famille et quand, effacé à la clôture ;
- `FactionWarReward` : distinctions reçues.

Les deux dernières sont dans l'effacement et l'export du compte. Un compte supprimé en cours de guerre emporte ses points ; un classement déjà figé ne change pas.

Un profil masqué n'est jamais nommé et aucune place sautée ne le trahit, mais ses points comptent. Dans une famille de 2, son coéquipier peut les déduire par soustraction.

## Allumer et éteindre

1. Migration `20261224110000_faction_war` appliquée.
2. `FACTION_WAR_ENABLED=true`, puis redéployer.
3. Programmer la route, ou l'appeler une fois : la première guerre s'ouvre.

Éteint : page introuvable, aucune lecture ni écriture. Les départs de famille pendant une coupure ne sont pas notés : les points gagnés avant ces départs sont perdus pour le camp.
