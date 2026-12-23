# Importer des cartes du TCG

Le script `scripts/import-cards.mjs` lit un fichier JSON et crée ou met à jour les cartes correspondantes. Les cartes créées sont **inactives** : elles n'apparaissent dans aucun booster tant qu'une activation n'a pas été décidée.

> **Base locale uniquement.** Le script refuse tout hôte autre que `127.0.0.1` ou `localhost`. L'import en production est une décision séparée, qui n'est pas prise ici. Ne pas contourner ce refus par un tunnel local vers la production.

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

Répartition préremplie, celle du [cahier T01](CAHIER_REATSU_TCG.md) : 14 communes, 8 rares, 4 épiques, 3 légendaires, 1 mythique, 0 Sommet. Une autre répartition donne un avertissement, pas un refus.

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
- **`active` n'est jamais modifié** sur une carte existante, et il n'existe pas d'option pour activer.
- **Rien n'est supprimé** : une carte du set absente du fichier est seulement signalée.
- Dans `metadata`, seules les clés `number`, `quote`, `game`, `image`, `imageAlt` et `exclusive` sont gérées. Les autres sont conservées.

## Ce que le script refuse

- Un modèle non rempli : chaque carte est listée avec ce qui lui manque.
- Un champ inconnu (faute de frappe) ou le champ `active`.
- Un code mal formé, un code ou un numéro en double, une rareté inconnue, un texte trop long.
- Une image absente, hors de `public/cartes/`, trop lourde, qui n'est pas un WebP ou pas au format 5:7.
- Un changement de rareté ou d'exclusivité sur une carte dont un joueur possède au moins un exemplaire.
- Un hôte non local, ou `--execute` sans le nom exact de la base dans `--confirm-database`.

## Reste à décider

- **L'activation** : comment et quand rendre les cartes disponibles dans les boosters. Le script ne le fait pas.
- **L'import en production** : méthode, sauvegarde préalable et responsable.
