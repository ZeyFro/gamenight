# Ajouter les cartes d'un jeu

## 1. Ton dossier

Un dossier par jeu, nommé comme le jeu (`gta-5`, `elden-ring`, `sommet`…), rangé dans `a-importer/` à la racine du projet. Dedans :

- **les images**, en PNG ou JPG, une par carte, dont le nom commence par le numéro : `1.png`, `02 le mineur.jpg`. L'image est la carte entière (cadre, nom, citation). Idéal : 800 × 1120 ou plus grand, même forme. Les coins seront arrondis : n'y mets rien d'important ;
- **le tableau**, un fichier `.csv` : copie [modeles/cartes-modele.csv](modeles/cartes-modele.csv), ouvre-le avec Excel, remplis, enregistre en « CSV UTF-8 ». Un exemple rempli : [modeles/cartes-exemple-minecraft.csv](modeles/cartes-exemple-minecraft.csv).

| Colonne | Quoi mettre |
|---|---|
| numéro | 1, 2, 3… le même que celui de l'image |
| nom | Le nom de la carte |
| rareté | Commune, Rare, Épique, Légendaire, Mythique ou Sommet |
| citation | La petite phrase, ou rien |
| description | Ce qu'on voit sur l'image, pour ceux qui ne la voient pas |

Un jeu complet : 14 communes, 8 rares, 4 épiques, 3 légendaires, 1 mythique. Les **Sommet** sont en plus : à la suite dans le même tableau (31, 32…), ou seules dans un dossier `sommet`.

## 2. Préparer

Le plus simple : demande à Claude « prépare les cartes du dossier a-importer/gta-5 ». Ou, toi-même, dans un terminal ouvert dans le projet (la première fois, tape `npm ci` avant) :

```
node scripts/preparer-cartes.mjs a-importer/gta-5
```

- **REFUSÉ** : la liste dit quoi corriger (image qui manque, doublon, rareté mal écrite…). Rien n'a changé : corrige et relance.
- **AVERTISSEMENT** : ce n'est pas bloquant, mais lis-le (image d'une autre forme, répartition différente).
- **OK** : une **planche** est créée dans ton dossier (`planche-gta-5.html`). Double-clique dessus.

## 3. Valider la planche

Regarde chaque carte : image entière et nette, nom et citation identiques à l'image. Une correction ? Change le dossier et relance. Quand tout est bon, demande à Claude de mettre les cartes en ligne (une PR, à fusionner par toi), puis attends la fin du déploiement.

Une fois les cartes dans le jeu, **ne change plus les numéros** : un joueur garderait le numéro et changerait de carte.

## 4. Mettre dans le jeu

Sur GitHub : **Actions** → **Cartes Production** → **Run workflow**. Choisis le jeu, puis l'action. Avant ta première écriture de la journée, fais la sauvegarde Neon ([détail](IMPORT_CARTES.md#avant--la-sauvegarde)).

| Ordre | Action | À recopier |
|---|---|---|
| 1 | `essai` (ne change rien). Attendu : « Erreurs : 0 ». Copie l'identifiant de la base. | rien |
| 2 | `importer` : les cartes arrivent, invisibles | l'identifiant, puis `IMPORTER GTA 5` |
| 3 | `activer` : elles sortent dans les boosters | l'identifiant, puis `ACTIVER GTA 5` |
| Retour | `desactiver` : plus dans les boosters, les joueurs gardent les leurs | l'identifiant, puis `DESACTIVER GTA 5` |

La phrase reprend le nom du dossier, en majuscules, avec des espaces à la place des tirets. Plusieurs jeux : lance-les l'un après l'autre, ils passent un par un.

Les cartes Sommet ont une ouverture spéciale : elle vient avec le réglage « spectacle » (`BOOSTER_SPECTACLE_ENABLED`), éteint tant que tu ne l'as pas validé. Sans lui, elles s'ouvrent comme les autres.
