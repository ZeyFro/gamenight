# Recette de GameNight dans Docker

Un GameNight complet sur ta machine : l'application construite comme en production, PostgreSQL 18, un faux Discord, un faux Steam, un faux Telegram. Rien ne sort de Docker : aucun vrai message, aucune vraie base.

## Démarrer

1. Installe et ouvre Docker Desktop. Sous Windows, ouvre ensuite **Git Bash** (ou WSL) dans le dossier du projet.
2. Lance :

   ```bash
   recette/lancer.sh
   ```

   La première fois : 3 à 10 minutes et 4 Go de disque. Ensuite : moins d'une minute.
3. Ouvre http://localhost:3400 (préfère `localhost` à `127.0.0.1` : les retours de Discord et de Steam y mènent).
4. Pour tout remettre comme au début :

   ```bash
   recette/remise-a-zero.sh
   ```
5. Pour arrêter (les données restent) :

   ```bash
   recette/arreter.sh
   ```

   `recette/arreter.sh --tout` supprime aussi les données et les images de la recette.

## Choisir les interrupteurs

```bash
recette/lancer.sh rien     # tout éteint
recette/lancer.sh prod     # comme en Production (défaut)
recette/lancer.sh tout     # tout allumé
recette/lancer.sh prod --lecture-seule                    # site en pause (READ_ONLY_MODE)
recette/lancer.sh tout RETENTION_CLEANUP_MODE=execute     # un réglage en plus
```

Changer d'état redémarre l'application sans la reconstruire et garde les données. La liste `prod` est dans `interrupteurs/prod.txt` ; `tout` prend chaque `…_ENABLED` trouvé dans le code testé, sauf `interrupteurs/jamais.txt`.

## Tester une autre branche

```bash
GN_CODE=/chemin/vers/un/autre/dossier recette/lancer.sh prod
```

L'image n'est refaite que si le code a changé (`--reconstruire` force). Garde la même variable `GN_CODE` pour les commandes suivantes. En changeant pour un code plus ancien, enchaîne avec `recette/remise-a-zero.sh` : la base garde sinon les migrations de l'autre branche.

## Changer l'heure

```bash
recette/temps.sh "2027-01-01 00:05"   # heure de Paris
recette/temps.sh +1j                  # aussi -2h, +30min, +1sem
recette/temps.sh reel                 # retour à la vraie heure
recette/temps.sh                      # affiche l'heure simulée
```

L'application, Prisma, PostgreSQL et le faux Discord changent d'heure ensemble, tout de suite, puis le temps continue. Les minuteries ne sautent pas : après un saut, lance toi-même les tâches.

Le navigateur garde sa vraie heure. Une session dure 30 jours : après un saut plus long, reconnecte-toi.

## Lancer une tâche planifiée

```bash
recette/tache.sh                      # liste
recette/tache.sh monthly-tasks
recette/tache.sh backfill/tournament-badges
```

Aucune tâche ne part toute seule. Une réponse 202 veut dire que le travail continue après la réponse.

## Se connecter

**Dans un navigateur de test.** Chrome doit envoyer les vrais noms vers les faux services. Ferme Chrome, puis lance-le avec un profil à part :

```bash
chrome --user-data-dir=/tmp/gn-recette --ignore-certificate-errors \
  --host-resolver-rules="MAP * 127.0.0.1:3491, EXCLUDE localhost, EXCLUDE 127.0.0.1" http://localhost:3400
```

« Se connecter avec Discord » affiche alors la liste des faux joueurs. La liaison Steam marche pareil. Ce Chrome-là ne voit plus Internet : c'est voulu. Sans ces options, le bouton mène au vrai Discord, qui refuse.

Avec Playwright : `launch({ args: ['--host-resolver-rules=MAP * 127.0.0.1:3491, EXCLUDE localhost, EXCLUDE 127.0.0.1'] })` et `newContext({ ignoreHTTPSErrors: true })`.

**Par cookie** : `authjs.session-token`, signé avec `AUTH_SECRET=recette-secret-de-session-sans-valeur` (voir `e2e/support/auth.ts`). Le compte doit exister en base.

| Qui | Identifiant |
| --- | --- |
| Joueurs 1 à 20 | `200000000000000001` à `200000000000000020` |
| Administrateur | joueur 1 (`GN_ADMINS=id1,id2` pour changer) |
| Serveur principal | `900000000000000001` (joueurs 1 à 17) |
| Autre serveur | `900000000000000002` (joueurs 16 à 20) |

## Voir et piloter les faux services

Tout passe par http://127.0.0.1:3490.

| Adresse | Effet |
| --- | --- |
| `GET /__journal` | tous les appels reçus ; filtres `?hote=discord.com&methode=POST&chemin=messages&depuis=12` |
| `DELETE /__journal` | vide le journal |
| `POST /__pannes` | provoque une erreur : `{"hote":"discord.com","chemin":"messages","statut":429,"fois":2}` |
| `GET /__pannes`, `DELETE /__pannes` | pannes en attente ; tout retirer |
| `GET /__etat`, `PUT /__etat`, `DELETE /__etat` | serveurs, membres, messages, Steam ; modifier ; état de départ |

Une panne accepte `hote`, `methode`, `chemin` (expression régulière, paramètres compris), `statut`, `corps`, `fois` (1 par défaut, 0 = jusqu'au retrait), `delaiMs` et `coupure`. Dans le journal, `"inconnu": true` signale une adresse que le faux service ne connaît pas encore.

Exemples de `PUT /__etat` :

```json
{"discord":{"mpFermes":["200000000000000002"]}}
{"discord":{"membres":{"900000000000000001":{"200000000000000005":null}}}}
{"discord":{"vocal":{"900000000000000001/200000000000000002":"900000000000000211"}}}
{"services":{"steam":{"76561190000000001":{"prive":true}}}}
```

Fausse commande ou faux bouton Discord, signé comme un vrai :

```bash
node recette/faux/interaction.mjs commande profil --membre 200000000000000002
node recette/faux/interaction.mjs bouton "gn:notifs:…" --membre 200000000000000002
node recette/faux/interaction.mjs ping --mauvaise-signature
```

## Jeu de données

`remise-a-zero.sh` recrée la base, applique les migrations, puis lance `recette/donnees/semer.mjs` s'il existe. Il tourne dans l'image de l'application, donc avec le client Prisma du code testé et l'heure simulée, et reçoit `DATABASE_URL` (`127.0.0.1:55600`, base `gamenight_recette`) et `FAUX_URL`. `GN_SEMEUR=hote` le lance avec le Node de la machine. `recette/donnees/discord.json`, facultatif, complète l'état de départ du faux Discord (même forme que `discord` dans `/__etat`).

## Parcours automatiques

De vrais clics dans Chromium, puis un contrôle en base et au journal des faux services. L'appli doit tourner ; chaque scénario repart du jeu de données. Un seul script à la fois.

| Commande | Contenu | Durée |
| --- | --- | --- |
| `node recette/parcours/lancer.mjs --continuer` | tous les écrans et parcours, 1440 px sombre | environ 12 min |
| `node recette/parcours/lancer.mjs "nom" --largeur=320,390,768 --theme=clair,sombre --lent` | un choix de scénarios (`--liste` donne les noms), d'écrans et de thèmes, connexion lente | selon le choix |
| `node recette/parcours/simultane.mjs --continuer` | les mêmes requêtes envoyées plusieurs fois ensemble, à deux ou trois comptes | environ 2 min |
| `node recette/parcours/temps.mjs --continuer` | jours, semaines, mois et saison qui passent, avec les tâches planifiées | environ 1 min |
| `node recette/parcours/steam.mjs --continuer` | XP en jouant sur Steam, seul et à deux, partage activé d'office, refusé, éteint | environ 2 min |

- Rien à régler : les adresses et secrets factices de l'environnement sont pris par défaut. `GN_CAPTURES` choisit le dossier des captures d'échec.
- Chaque ligne est `OK`, `KO` ou `··` (sans objet : interrupteur éteint). Une ligne « sans objet » n'est pas une réussite.
- Interrupteurs éteints : `recette/lancer.sh tout`, puis `lancer.mjs garder` (retient les vraies requêtes des boutons), puis `recette/lancer.sh rien` ou `prod`, puis `lancer.mjs`. Les pages éteintes doivent répondre « introuvable », sans lien vers elles, sans écriture ni envoi, même en rejouant ces requêtes. Refaire « garder » après chaque reconstruction.
- `simultane`, `temps` et `steam` se jouent tout allumé.
- Ce qui manque : l'import des cartes, les fichiers envoyés, la présence vocale et tout ce que liste « Ce que ça ne prouve pas ».

## Vérifier l'environnement

```bash
recette/essai.sh
```

Contrôle l'étanchéité, les faux noms, les signatures, les pannes et le temps simulé. Il ne juge pas l'application.

## Ce que ça ne prouve pas

- **Vercel** : pas de limite de durée, pas d'instances multiples, pas de réseau de diffusion, pas de vérification des migrations au build.
- **Neon** : l'application parle à un PostgreSQL ordinaire par le moteur Prisma, pas par l'adaptateur Neon. Pas de mise en veille ni de coupure réseau réelle.
- **Le vrai Discord** : le faux vérifie les limites de taille courantes, mais pas les permissions des salons ni les vraies limites de débit. Il n'a pas de passerelle temps réel, donc pas de présence vocale. L'affichage des messages n'est pas montré.
- **Les vrais Steam, IGDB, DeepL, Epic, etc.** : réponses inventées et stables.
- **Le HTTPS du site** : l'adresse est en `http://localhost`, donc les cookies `Secure` et HSTS ne sont pas essayés.
- **Les vrais réglages de Production** : `prod.txt` recopie les relevés de `docs/ALLUMAGES.md`, qui ne montrent pas les valeurs « Sensitive ».
- **Les notifications push** : l'envoi est capté, le téléphone ne sonne pas.

Décision de Maxime du 28/12 : une simulation complète réussie suffit à mettre une ligne au vert quand le vrai essai demanderait des heures ou des jours (la preuve le précise).

## Réglages facultatifs

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `GN_CODE` | dossier du code à tester | ce dépôt |
| `GN_PORT`, `GN_PORT_BASE`, `GN_PORT_FAUX`, `GN_PORT_FAUX_TLS` | ports sur 127.0.0.1 | 3400, 55600, 3490, 3491 |
| `GN_SOUS_RESEAU` | plage du réseau fermé, si elle gêne la tienne | `11.77.0.0/24` |
| `GN_ADMINS` | administrateurs | joueur 1 |
| `GN_SEMEUR` | `hote` : semeur lancé hors de Docker | dans l'image |
| `GN_DOCKER_ARGS` | options en plus pour `docker build` | aucune |

Derrière un proxy qui refait le TLS, mets son certificat dans un dossier sous le nom `ca-bundle.crt` :

```bash
export GN_DOCKER_ARGS="--network host --build-context ca=/dossier/du/certificat --build-arg HTTPS_PROXY=$HTTPS_PROXY --build-arg NO_PROXY=$NO_PROXY"
```

Le dossier `recette/` est ignoré par le `.gitignore` du projet (sorties de Playwright) : un nouveau fichier s'ajoute avec `git add -f`.
