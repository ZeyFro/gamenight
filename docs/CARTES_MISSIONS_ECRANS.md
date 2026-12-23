# Cartes et missions : contrat pour les écrans

Tout ce dont les futurs écrans ont besoin, côté serveur. Les règles du jeu restent dans les services (`src/lib/tcg/`, `src/lib/missions/`) ; ces fonctions ne font que les relier à la session.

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
| `getWorkshopScreen()` | `TCG_ENABLED` | Fragments, gain et coût par rareté, doublons recyclables, `craft` (fabrications possibles par jeu et par rareté), nombre de manquantes dont exclusives |
| `getAlbumGamesScreen()` | + `TCG_USAGES_ENABLED` | Total et liste des jeux : `key`, `name`, possédées / total / manquantes / %, aussi par rareté ; `missingExclusive` par jeu et au total |
| `getAlbumGameScreen(key)` | + `TCG_USAGES_ENABLED` | Un jeu et ses cartes **possédées** (quantité, doublons, recyclable, retirée). `game: null` = jeu inconnu |
| `getAlbumRewardsScreen()` | + `TCG_USAGES_ENABLED` | Jeux complétés un jour (`completedGames` : `key`, `name`, `completedAt`, `missing`), badges et cosmétiques liés, avec `obtainedAt` (`null` = à gagner). Voir « Récompense d'un jeu complet » |
| `getMyProfileCardsScreen()` | + `TCG_USAGES_ENABLED` | Avatar, vitrine, cartes choisissables, maximum de la vitrine |
| `getMemberProfileCards(userId)` | + `TCG_USAGES_ENABLED` | `profile` : avatar et vitrine d'un autre membre, sans quantité ; `null` si inconnu ou hors communauté |
| `getXpBoostScreen()` | + `TCG_USAGES_ENABLED` | Boost actif et sa fin, utilisés et **restants** aujourd'hui, barème, doublons utilisables, `blocker` |
| `getMissionsScreen()` | `MISSIONS_ENABLED` | Missions du jour et de la semaine, remises à zéro ; `chests` = `disabled` si `TCG_ENABLED` est éteint, sinon coffre du jour et paliers de la semaine |

À savoir :

- **Booster gratuit** : il se gagne en jouant et arrive seul dans le stock. Il n'y a rien à réclamer.
- **Chances** : ce sont les constantes du tirage. Si une rareté n'a aucune carte disponible, le tirage se replie sur la rareté en dessous ([cahier, T04](CAHIER_REATSU_TCG.md)) : la chance affichée n'est alors pas la chance réelle.
- **Première lecture des missions** : elle tire les missions de la période, donc elle écrit. C'est voulu et sans risque : recharger ne change pas le tirage ([moteur](MISSIONS_MOTEUR.md)). `getAlbumRewardsScreen` écrit aussi, seulement si une récompense est due et manque. Toutes les autres lectures n'écrivent rien.
- **`getMemberProfileCards` ne remplace pas l'accès à la fiche** (profil masqué, amis seulement) : la page appelle d'abord `getPoteAccess`, comme `src/app/potes/[id]`.
- **Remises à zéro** (`resetsAt`) : minuit ou lundi minuit à Paris, changements d'heure compris.

## Actions

| Fonction | Entrée | Interrupteurs | Résultat si `ok` | Lectures à rafraîchir |
|---|---|---|---|---|
| `buyBoosterAction()` | aucune | `TCG_ENABLED` | `boosters`, `xpBalance` | boosters |
| `openBoosterAction()` | aucune | `TCG_ENABLED` | `cards` (avec `isNew`), `boostersLeft` | boosters, album, atelier, boost, missions |
| `recycleCardAction({ cardId, count? })` | `count` : 1 par défaut | `TCG_ENABLED` | `recycled`, `fragmentsGained`, `fragments`, `copiesLeft`, `rarity` | atelier, album, boost, missions |
| `craftCardAction({ gameKey, rarity })` | `key` d'un jeu, rareté | `TCG_ENABLED` | `card` (la carte obtenue), `cost`, `fragments` (restants) | atelier, album, boost, missions |
| `setAvatarCardAction({ cardId })` | carte possédée | + `TCG_USAGES_ENABLED` | `avatarCardId` | profil |
| `clearAvatarCardAction()` | aucune | + `TCG_USAGES_ENABLED` | rien de plus | profil |
| `setShowcaseAction({ cardIds })` | 0 à 3 cartes, dans l'ordre | + `TCG_USAGES_ENABLED` | `showcaseCardIds` | profil |
| `activateXpBoostAction({ cardId })` | doublon | + `TCG_USAGES_ENABLED` | `percent`, `startsAt`, `expiresAt`, `copiesLeft`, `rarity` | boost, album, atelier |
| `openDailyChestAction()` | aucune | `MISSIONS_ENABLED` + `TCG_ENABLED` | `boosters` | missions, boosters |
| `openWeeklyChestAction()` | aucune | `MISSIONS_ENABLED` + `TCG_ENABLED` | `boosters`, `credited` (paliers ouverts d'un coup) | missions, boosters |

- **Rafraîchir** : l'achat revalide `/`, `/profil`, `/profil/boutique` (solde affiché) et `/cartes` ; ouverture, recyclage, fabrication et boost toutes les pages `/cartes…`, et `/missions` sauf pour le boost ; avatar et vitrine `/cartes/atelier`, `/profil` et `/potes/[id]` ; les coffres `/missions` et `/cartes`. Chaque nouvel écran ajoute son `revalidatePath` dans l'action concernée.
- **Double clic** : désactiver le bouton pendant l'attente. Deux achats réussis sont deux achats ; un booster, un doublon ou un coffre n'est jamais compté deux fois.
- **Ouverture** : les cartes sont acquises dès la réponse. L'animation ne fait que les montrer, et l'interrompre ne perd rien.

## Fabrication

Décision du propriétaire (22/12/2026) : le joueur choisit **un jeu et une rareté**, et reçoit **une carte au hasard parmi celles qui lui manquent**. Il n'existe plus de fabrication d'une carte précise.

- Coût inchangé, en fragments de la rareté : 10 / 50 / 200 / 1 000.
- Jamais de carte exclusive, retirée, Mythique ou Sommet. Tirage uniforme côté serveur, dans la transaction.
- La carte obtenue est toujours nouvelle (1 exemplaire). L'écran la découvre dans la réponse, comme à l'ouverture d'un booster.
- Un refus ne débite rien. Ordre des refus : rareté non fabricable, jeu inconnu, rien ne manque, fragments insuffisants.
- Un jeu importé mais pas activé répond exactement comme un jeu inconnu.

`getWorkshopScreen().craft` liste les jeux : `key`, `name`, `missingExclusive` et, par rareté fabricable, `missing` (cartes que la fabrication peut donner), `cost`, `fragments`, `blocker` (`null` = possible, sinon `nothing_missing` ou `insufficient_fragments`, avec la phrase que l'action renverrait).

## Récompense d'un jeu complet

Album d'un jeu à 100 %, exclusives comprises, au même décompte que l'album affiché : le badge « Album complet », le titre « Maître de l'album » et l'aura « Poussière cosmique » (`aura-poussiere-cosmique`), donnés **une seule fois** par membre et par communauté. Service : `src/lib/tcg/album-reward-service.ts`.

- **Génériques**, pas un par jeu : les titres équipables sont un catalogue fixe dans le code, et un badge par jeu annoncerait les jeux dans la grille de badges. Un nouveau jeu compte donc sans rien ajouter. Chaque jeu complété reste noté avec sa date.
- **Jamais retirée** : ni une carte ajoutée au jeu (`missing` repasse au-dessus de 0), ni un recyclage.
- **Quand** : juste après une ouverture, une fabrication, un échange ou l'achat d'une carte, hors de leur transaction : une panne est journalisée et ne les fait pas échouer. Rattrapage à la prochaine carte, à `getAlbumRewardsScreen()` et à l'ouverture de la personnalisation du profil.
- **Discret** : aucune XP, annonce Discord, MP ni notification. L'écran d'album est le seul à le montrer.
- **« Autres cartes »** n'est pas un jeu et ne donne rien.
- **Badge** : créé par la réconciliation quotidienne (`/api/backfill/seed-reconcile`), seulement une fois les deux interrupteurs allumés. Avant, `badges` est vide ; il est ensuite donné à ceux qui y ont droit.
- **Activer toutes les cartes d'un jeu d'un coup** : un jeu activé en partie pourrait être complété trop tôt, et la récompense resterait acquise.

**L'aura** : légendaire, jamais vendue ni mise en rotation ; l'album en montre l'aperçu (`AuraLayer`, figé avec « réduire les animations ») et elle s'équipe depuis la personnalisation du profil, comme le titre. Ceux qui avaient complété un jeu avant son ajout la reçoivent au passage suivant. Un autre cosmétique d'album = une entrée dans `PROFILE_COSMETICS` (`src/lib/profile-cosmetics.ts`) avec la règle `completedAlbums`, rien d'autre pour l'octroi.

## Pages

| Page | Interrupteurs | Contenu |
|---|---|---|
| `/cartes/album` | `TCG_ENABLED` + `TCG_USAGES_ENABLED` | Progression totale et par jeu, récompense d'un jeu complet (appelle `getAlbumRewardsScreen()`) |
| `/cartes/album/[jeu]` | les deux | Progression par rareté, cartes possédées, carte en grand. `[jeu]` = `AlbumGame.key` encodée ; inconnue = page introuvable |
| `/cartes/atelier` | `TCG_ENABLED` | Fragments, fabrication, recyclage. Avec `TCG_USAGES_ENABLED` : boost d'XP, avatar et vitrine |

Les onglets (`CartesTabs`) ne montrent que les pages ouvertes. Garde des cartes manquantes : `src/app/cartes/missing-cards.integration.test.ts`, à étendre à toute nouvelle page de cartes.

## Vitrine sur un profil

`src/components/cartes/CardShowcase.tsx` : carte d'avatar et vitrine en lecture seule, sans état ni action, utilisable dans un composant serveur. Rend `null` si le membre n'a rien choisi, et s'adapte à la largeur de son conteneur. Il n'a pas de titre : la page met le sien, seulement s'il y a quelque chose à montrer.

Fiche d'un autre membre : **`getPoteAccess` d'abord**, la lecture des cartes ensuite. `getMemberProfileCards` ne vérifie ni le profil masqué ni le réglage « amis seulement ».

```tsx
const access = await getPoteAccess(viewer.id, id); // le lecteur, puis le membre regardé
if (access !== "self" && access !== "friend") … // fiche refusée ou réduite : ne pas lire les cartes
const cards = await getMemberProfileCards(id);
// …
{cards.state === "ok" && cards.profile && <CardShowcase cards={cards.profile} />}
```

Son propre profil : `getMyProfileCardsScreen()`, dont la réponse `ok` se passe telle quelle à `cards`. Interrupteur éteint : `state: "disabled"`, donc rien.

## Une carte

Champs : `cardId`, `code`, `name`, `rarity`, `setCode`, `game`, `number`, `image`, `imageAlt`, `quote`, `exclusive`. `Card.metadata` n'est jamais renvoyé brut : `src/lib/tcg/card-view.ts` est son seul lecteur d'affichage.

`image`, `quote`, `number` et `game` peuvent être `null` : prévoir un visuel de remplacement. `imageAlt` vaut le nom de la carte s'il manque.

## Cartes manquantes

L'album ne dit que **combien** il en manque, par jeu et par rareté. Aucun nom, code, identifiant, image ou numéro ne sort.

- Les actions sur une carte répondent la même chose pour une carte manquante et pour un identifiant inexistant.
- Un jeu importé mais pas encore activé n'apparaît nulle part.
- `getAlbum` (`album-service.ts`) renvoie aussi les cartes non possédées : ne pas le brancher à un écran.
- Exclusives manquantes : leur nombre est donné par jeu et au total, jamais par rareté. Limite : `craft[].rarities[].missing` ne les compte pas, alors que l'album par rareté les compte ; la différence donne donc leur nombre par rareté. Aucune identité n'en sort.
- Limite : les numéros des cartes possédées laissent deviner les numéros absents, pas leur contenu. Ne pas afficher d'emplacement vide numéroté.

### Décompte

| Carte | Compte dans le total ? |
|---|---|
| Active | Oui |
| Active et exclusive | Oui (décision du propriétaire, 22/12/2026) |
| Retirée du catalogue mais possédée | Non. Elle reste affichée (`retired: true`) et comptée à part dans `retiredOwned` |

Un album ne peut donc pas atteindre 100 % avec les boosters et la fabrication seuls. `missingExclusive` sert à l'expliquer, par exemple « dont 2 exclusives, à gagner par des exploits ou dans la Tour ».
