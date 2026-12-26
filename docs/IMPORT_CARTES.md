# Importer des cartes du TCG

> Pour ajouter un jeu, suivre [AJOUTER_DES_CARTES.md](AJOUTER_DES_CARTES.md) : le fichier JSON et les images sont alors produits par `scripts/preparer-cartes.mjs`. Ce document détaille le format et les garanties.

Le script `scripts/import-cards.mjs` lit un fichier JSON et crée ou met à jour les cartes correspondantes. Les cartes créées sont **inactives** : elles n'apparaissent dans aucun booster tant qu'une activation n'a pas été décidée.

> **Base locale uniquement.** Le script refuse tout hôte autre que `127.0.0.1` ou `localhost`. La production passe seulement par le [workflow GitHub](#4-importer-et-activer-en-production). Ne pas contourner ce refus par un tunnel local vers la production.

## 1. Remplir le modèle

Le modèle Minecraft est [data/cartes/minecraft.json](../data/cartes/minecraft.json) : 30 cartes, de `mc-001` à `mc-030`. À remplir pour chaque carte : `name`, `imageAlt` et, si voulu, `quote`. Le reste est prérempli et peut être modifié.

| Champ | Obligatoire | Contenu |
|---|---|---|
| `code` | Oui | Identifiant unique, comme `mc-001` (80 caractères au plus). Ne plus le changer après l'import : un nouveau code crée une nouvelle carte. |
| `name` | Oui | Nom de la carte, 120 caractères au plus. |
| `rarity` | Oui | `COMMON`, `RARE`, `EPIC`, `LEGENDARY`, `MYTHIC` ou `SUMMIT`. |
| `set` | Oui | `minecraft`. Un seul set par fichier. |
| `number` | Oui | Numéro de collection, de 1 à 999, unique dans le fichier, sans guillemets. |
| `quote` | Non | Petite citation. Laisser `""` s'il n'y en a pas. |
| `game` | Oui | Nom du jeu : `Minecraft`. |
| `image` | Oui | Chemin public de l'image, comme `/cartes/minecraft/mc-001.webp`. |
| `imageAlt` | Oui | Description de l'image pour les personnes qui ne la voient pas. |
| `exclusive` | Non | `true` si la carte ne doit jamais sortir d'un booster, sinon `false`. |

Répartition préremplie, celle du [cahier T01](CAHIER_REATSU_TCG.md) : 14 communes, 8 rares, 4 épiques, 3 légendaires, 1 mythique. Les Sommet sont en plus, en nombre libre. Une autre répartition donne un avertissement, pas un refus.

Exemple **fictif**, à ne pas recopier :

```json
{
  "code": "zz-001",
  "name": "Carte d'exemple",
  "rarity": "COMMON",
  "set": "exemple",
  "number": 1,
  "quote": "Citation d'exemple.",
  "game": "Jeu d'exemple",
  "image": "/cartes/exemple/zz-001.webp",
  "imageAlt": "Description d'exemple de l'illustration",
  "exclusive": false
}
```

## 2. Préparer les images

- Emplacement : `public/cartes/minecraft/`, avec le nom exact indiqué dans `image`, en minuscules.
- Format : un vrai WebP. Renommer un PNG en `.webp` ne suffit pas, le contenu est vérifié.
- Dimensions : 800 × 1120 pixels. Une autre taille au format 5:7 donne un avertissement ; un autre format est refusé.
- Poids : 250 Ko au plus (1 Ko = 1 024 octets).
- Contenu : l'image est la **carte entière**, avec le cadre, le nom et la citation (marges transparentes admises). L'application ne réécrit rien par-dessus : ses textes ne servent qu'aux lecteurs d'écran.

## 3. Lancer le script

Depuis la racine du dépôt. L'adresse de la base se donne dans `CARDS_DATABASE_URL`, jamais dans `DATABASE_URL`, pour ne pas viser une base par accident.

```bash
# Vérifier seulement le fichier et les images, sans base (se termine par un refus « CARDS_DATABASE_URL est absente »)
node scripts/import-cards.mjs

# Comparer avec la base locale : aucune écriture (comportement par défaut)
CARDS_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55439/gamenight_test node scripts/import-cards.mjs

# Écrire
CARDS_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55439/gamenight_test node scripts/import-cards.mjs --execute --confirm-database=gamenight_test
```

Sous PowerShell, définir d'abord la variable : `$env:CARDS_DATABASE_URL = "postgresql://…"`.

Pour un autre jeu, ajouter `--file=data/cartes/<jeu>.json`.

Le rapport liste les cartes créées, mises à jour (avec les champs changés), inchangées et en erreur. Codes de sortie : `0` réussite ou essai sans écriture, `1` erreur inattendue (transaction annulée), `2` refus (aucune écriture).

## Ce que le script garantit

- **Tout ou rien** : une seule erreur dans le fichier, ou une panne pendant l'écriture, et aucune carte n'est écrite.
- **Relançable** : une deuxième exécution identique n'écrit rien.
- **`active` n'est jamais modifié** sur une carte existante, et ce script n'a pas d'option pour activer.
- **Rien n'est supprimé** : une carte du set absente du fichier est seulement signalée.
- Dans `metadata`, seules les clés `number`, `quote`, `game`, `image`, `imageAlt` et `exclusive` sont gérées. Les autres sont conservées.

## Ce que le script refuse

- Un modèle non rempli : chaque carte est listée avec ce qui lui manque.
- Un champ inconnu (faute de frappe) ou le champ `active`.
- Un code déjà pris par un autre jeu.
- Sur une carte possédée, un nom qui était celui d'une autre carte (numéros échangés ou décalés). Tout autre changement est marqué « ATTENTION » dans le rapport, avec l'ancien et le nouveau nom : le lire avant d'importer.
- Un code mal formé, un code ou un numéro en double, une rareté inconnue, un texte trop long.
- Une image absente, hors de `public/cartes/`, trop lourde, qui n'est pas un WebP ou pas au format 5:7.
- Un changement de rareté ou d'exclusivité sur une carte dont un joueur possède au moins un exemplaire.
- Un hôte non local, ou `--execute` sans le nom exact de la base dans `--confirm-database`.

## 4. Importer et activer en production

Le workflow **Cartes Production** (`.github/workflows/cards-production.yml`) se lance à la main, depuis `main`. Seul Maxime décide de le lancer. On choisit un jeu (la liste de `scripts/cards-games.mjs`) : il ne traite que `data/cartes/<jeu>.json` et les cartes de ce jeu.

> Le secret utilisé est celui des migrations. L'environnement GitHub `production-migrations` n'a pas de relecteur : toute personne autorisée à lancer un workflow peut lancer celui-ci. Les deux confirmations protègent d'une erreur, pas d'un accès malveillant.

| Action | Effet | Phrase à recopier (exemple) |
|---|---|---|
| `essai` (par défaut) | Compare le fichier à la base. N'écrit rien. | aucune |
| `importer` | Crée ou met à jour les cartes du jeu, **inactives** à la création | `IMPORTER MINECRAFT` |
| `activer` | Rend ces cartes disponibles dans les boosters | `ACTIVER MINECRAFT` |
| `desactiver` | Retire les cartes du jeu des boosters (ne dépend pas du fichier) | `DESACTIVER MINECRAFT` |

La phrase est le verbe suivi du nom de dossier du jeu en majuscules, tirets remplacés par des espaces : `IMPORTER GARRYS MOD`.

Pour écrire, il faut aussi recopier l'**identifiant de la base** affiché par l'essai : son nom suivi de huit caractères (`<nom>-1a2b3c4d`). Ils changent si la base change, même quand le nom reste le même.

**Plusieurs jeux** : on peut les lancer à la suite. Ils attendent dans la même file que les migrations et passent un par un, sans s'annuler (`queue: max`).

### Avant : la sauvegarde

1. Dans Neon, créer une branche de sauvegarde à partir de la branche de production, et noter son nom et l'heure.
2. Vérifier que cette branche s'ouvre.
3. Le résumé du workflow note aussi l'heure UTC juste avant l'action.

### Dans l'ordre

1. Vérifier que le jeu est fusionné dans `main` et déployé (les images sont servies par le site).
2. Lancer `essai`. Attendu la première fois : « À créer : 30 », « Erreurs : 0 ». Noter l'identifiant de la base et le nombre de cartes actives des autres jeux.
3. Lancer `importer`, avec l'identifiant et la phrase.
4. Relancer `essai` et contrôler (ci-dessous).
5. Plus tard, et séparément : lancer `activer`.

### Après : le contrôle

L'essai doit afficher, et l'import le vérifie avant de valider ses écritures :

- « Cartes <jeu> en base : 30 sur 30 » (plus les Sommet éventuelles), dont 0 active après l'import, toutes après l'activation ;
- répartition `14/8/4/3/1/0` : 14 communes, 8 rares, 4 épiques, 3 légendaires, 1 mythique, puis les Sommet. Un écart est signalé par un « AVERTISSEMENT », sans blocage ;
- « Inchangées : 30 », « Erreurs : 0 » ;
- le même nombre de cartes actives des autres jeux qu'avant.

Après l'activation, ouvrir l'album dans l'application et vérifier que les cartes et leurs images s'affichent.

### Revenir en arrière

- **Retirer les cartes des boosters** : lancer `desactiver`. Les exemplaires déjà gagnés restent dans les albums. C'est le retour arrière normal, toujours possible.
- **Corriger un texte** : corriger le fichier dans une PR, puis relancer `importer`. L'état actif ou inactif ne change pas.
- **Import en échec** : rien n'a été écrit. Lire l'erreur, puis relancer `essai`.
- **Restaurer la sauvegarde Neon** : en dernier recours et sur décision de Maxime, car tout ce qui a été écrit depuis serait perdu. Des cartes importées mais inactives ne gênent personne : cela ne justifie pas une restauration.

Aucune action ne supprime de carte.
