# Cartes et missions : contrat pour les écrans

Tout ce dont les futurs écrans ont besoin, côté serveur. **Aucun écran, aucune route, aucune migration ici.** Les règles du jeu restent dans les services (`src/lib/tcg/`, `src/lib/missions/`) ; ces fonctions ne font que les relier à la session.

| Fichier | Contenu | À appeler depuis |
|---|---|---|
| `src/app/cartes/reads.ts`, `src/app/missions/reads.ts` | Lectures | composant **serveur** |
| `src/app/cartes/actions.ts`, `src/app/missions/actions.ts` | Actions (POST) | composant **client**, sur un clic |

## Règles communes

- **Identité** : toujours le membre de la session, dans sa communauté active. Aucune fonction n'accepte un identifiant de communauté ; seul `getMemberProfileCards` accepte celui d'un autre membre.
- **Ordre des contrôles** : interrupteur, session, limite de débit (actions), entrée, règle du jeu. Interrupteur éteint : ni la session ni la base ne sont lues.
- **Une action ne s'appelle jamais pendant un rendu** : une simple visite ouvrirait un booster. Garde : `src/app/cartes/booster-opening-guard.test.ts`.
- **Erreur inattendue** (panne) : elle est levée, jamais transformée en refus. L'écran la traite comme toute erreur de l'application.

### État d'une lecture

| `state` | Sens |
|---|---|
| `disabled` | Interrupteur éteint |
| `signed_out` | Pas de session valide |
| `not_member` | Connecté, sans adhésion active (ou serveur pas encore choisi) |
| `ok` | Données présentes. « Vide » = `ok` avec des zéros ou des listes vides |

### Réponse d'une action

`{ ok: true, … }` ou `{ ok: false, reason, error }`. `error` est une phrase française à afficher telle quelle.

| `reason` | Sens |
|---|---|
| `disabled`, `signed_out`, `not_member` | Comme ci-dessus |
| `rate_limited` | Trop d'actions en une minute (10 ; 20 pour ouvrir et recycler) |
| `invalid` | Entrée mal formée |
| `refused` | Règle du jeu (solde, plafond, carte non possédée…) |

## Lectures

| Fonction | Interrupteurs | Contenu si `ok` |
|---|---|---|
| `getBoosterScreen()` | `TCG_ENABLED` | Stock, solde d'XP, prix, achats restants, booster gratuit du jour (`obtained` / `not_yet`), prochaine remise à zéro, `buyBlocker` et `openBlocker` (`null` = possible, sinon `code` et `message`), chances par rareté |
| `getWorkshopScreen()` | `TCG_ENABLED` | Fragments, gain et coût par rareté, doublons recyclables, cartes refabricables, nombre de manquantes |
| `getAlbumGamesScreen()` | + `TCG_USAGES_ENABLED` | Total et liste des jeux : `key`, `name`, possédées / total / manquantes / %, aussi par rareté |
| `getAlbumGameScreen(key)` | + `TCG_USAGES_ENABLED` | Un jeu et ses cartes **possédées** (quantité, doublons, recyclable, retirée). `game: null` = jeu inconnu |
| `getMyProfileCardsScreen()` | + `TCG_USAGES_ENABLED` | Avatar, vitrine, cartes choisissables, maximum de la vitrine |
| `getMemberProfileCards(userId)` | + `TCG_USAGES_ENABLED` | `profile` : avatar et vitrine d'un autre membre, sans quantité ; `null` si inconnu ou hors communauté |
| `getXpBoostScreen()` | + `TCG_USAGES_ENABLED` | Boost actif et sa fin, utilisés et **restants** aujourd'hui, barème, doublons utilisables, `blocker` |
| `getMissionsScreen()` | `MISSIONS_ENABLED` | Missions du jour et de la semaine, remises à zéro ; `chests` = `disabled` si `TCG_ENABLED` est éteint, sinon coffre du jour et paliers de la semaine |

À savoir :

- **Booster gratuit** : il se gagne en jouant et arrive seul dans le stock. Il n'y a rien à réclamer.
- **Chances** : ce sont les constantes du tirage. Si une rareté n'a aucune carte disponible, le tirage se replie sur la rareté en dessous ([cahier, T04](CAHIER_REATSU_TCG.md)) : la chance affichée n'est alors pas la chance réelle.
- **Première lecture des missions** : elle tire les missions de la période, donc elle écrit. C'est voulu et sans risque : recharger ne change pas le tirage ([moteur](MISSIONS_MOTEUR.md)). Toutes les autres lectures n'écrivent rien.
- **`getMemberProfileCards` ne remplace pas l'accès à la fiche** (profil masqué, amis seulement) : la page appelle d'abord `getPoteAccess`, comme `src/app/potes/[id]`.
- **Remises à zéro** (`resetsAt`) : minuit ou lundi minuit à Paris, changements d'heure compris.

## Actions

| Fonction | Entrée | Interrupteurs | Résultat si `ok` | Lectures à rafraîchir |
|---|---|---|---|---|
| `buyBoosterAction()` | aucune | `TCG_ENABLED` | `boosters`, `xpBalance` | boosters |
| `openBoosterAction()` | aucune | `TCG_ENABLED` | `cards` (avec `isNew`), `boostersLeft` | boosters, album, atelier, boost, missions |
| `recycleCardAction({ cardId, count? })` | `count` : 1 par défaut | `TCG_ENABLED` | `recycled`, `fragmentsGained`, `fragments`, `copiesLeft`, `rarity` | atelier, album, boost, missions |
| `craftCardAction({ cardId })` | carte déjà possédée | `TCG_ENABLED` | `cost`, `fragments`, `quantity`, `rarity` | atelier, album, boost, missions |
| `setAvatarCardAction({ cardId })` | carte possédée | + `TCG_USAGES_ENABLED` | `avatarCardId` | profil |
| `clearAvatarCardAction()` | aucune | + `TCG_USAGES_ENABLED` | rien de plus | profil |
| `setShowcaseAction({ cardIds })` | 0 à 3 cartes, dans l'ordre | + `TCG_USAGES_ENABLED` | `showcaseCardIds` | profil |
| `activateXpBoostAction({ cardId })` | doublon | + `TCG_USAGES_ENABLED` | `percent`, `startsAt`, `expiresAt`, `copiesLeft`, `rarity` | boost, album, atelier |
| `openDailyChestAction()` | aucune | `MISSIONS_ENABLED` + `TCG_ENABLED` | `boosters` | missions, boosters |
| `openWeeklyChestAction()` | aucune | `MISSIONS_ENABLED` + `TCG_ENABLED` | `boosters`, `credited` (paliers ouverts d'un coup) | missions, boosters |

- **Rafraîchir** : seul l'achat revalide aujourd'hui des pages (`/`, `/profil`, `/profil/boutique`, où le solde est affiché). Chaque nouvel écran ajoute son `revalidatePath` dans l'action concernée.
- **Double clic** : désactiver le bouton pendant l'attente. Deux achats réussis sont deux achats ; un booster, un doublon ou un coffre n'est jamais compté deux fois.
- **Ouverture** : les cartes sont acquises dès la réponse. L'animation ne fait que les montrer, et l'interrompre ne perd rien.

## Une carte

Champs : `cardId`, `code`, `name`, `rarity`, `setCode`, `game`, `number`, `image`, `imageAlt`, `quote`, `exclusive`. `Card.metadata` n'est jamais renvoyé brut : `src/lib/tcg/card-view.ts` est son seul lecteur d'affichage.

`image`, `quote`, `number` et `game` peuvent être `null` : prévoir un visuel de remplacement. `imageAlt` vaut le nom de la carte s'il manque.

## Cartes manquantes

L'album ne dit que **combien** il en manque, par jeu et par rareté. Aucun nom, code, identifiant, image ou numéro ne sort.

- Les actions sur une carte répondent la même chose pour une carte manquante et pour un identifiant inexistant.
- Un jeu importé mais pas encore activé n'apparaît nulle part.
- `getAlbum` (`album-service.ts`) renvoie aussi les cartes non possédées : ne pas le brancher à un écran.
- Limite : les numéros des cartes possédées laissent deviner les numéros absents, pas leur contenu. Ne pas afficher d'emplacement vide numéroté.

### Décompte

| Carte | Compte dans le total ? |
|---|---|
| Active | Oui |
| Active et exclusive | Oui (règle existante de `album-rules.ts`) |
| Retirée du catalogue mais possédée | Non. Elle reste affichée (`retired: true`) et comptée à part dans `retiredOwned` |

## À confirmer par Maxime

1. **Fabrication.** Le cahier (T05) prévoit de « fabriquer une carte précise », mais l'album ne montre pas les cartes manquantes : le joueur ne peut donc pas choisir celle qui lui manque. En attendant, seules les cartes **déjà possédées** sont refabricables, ce qui sert peu. Recommandation : fabriquer **une carte manquante au hasard**, d'un jeu et d'une rareté choisis, au même coût. Rien ne serait révélé avant la fabrication. C'est une nouvelle règle, donc une autre PR.
2. **Cartes exclusives dans le total.** Elles comptent aujourd'hui : un album ne peut pas atteindre 100 % avec les seuls boosters.
