# Mise à jour du serveur maison

`deploy/maj/maj.sh` livre `main` sur le serveur, à la main ou par un bouton Telegram. Il remplace les étapes 85 à 90 du [guide](GUIDE_JOUR_J.md). Rien n'est installé ni allumé par le dépôt.

**Appuyer sur le bouton exécute sur le serveur, en root, ce qui est dans `main`.** Protéger le compte GitHub et `main` protège donc aussi le serveur.

## Ce que fait une mise à jour
1. Verrou : une seule à la fois.
2. `git fetch` de `main` (le code du serveur n'est pas encore touché). Déjà à jour : rien d'autre.
3. Sauvegarde de la base (`deploy/sauvegarde.sh`). En échec : **arrêt, rien n'a changé**.
4. L'image de l'application **en marche** est mise de côté (`gamenight-app:precedente`).
5. Code, construction, `prisma migrate deploy`, redémarrage.
6. Santé, deux fois de suite, 3 minutes au plus : `/api/health` et la page d'accueil (en essai `isolated`, où `/api/health` répond 503 exprès, la page d'accueil seule).
7. Alerte Telegram, succès ou échec.

| Ce qui échoue | Ce que fait le script |
|---|---|
| GitHub, clé, sauvegarde | arrêt, rien n'a changé |
| Construction | code remis ; l'application n'a pas été redémarrée |
| Migration | code remis, pas de redémarrage ; **voir ci-dessous** |
| Redémarrage ou santé | code et image précédents remis et redémarrés, santé revérifiée |

**Jamais automatiquement** : annuler une migration, la marquer résolue, restaurer la base. L'ancien code tourne donc sur le nouveau schéma, ce qui est sûr tant que les migrations sont additives ([MIGRATIONS.md](MIGRATIONS.md)).

## Installation (une fois)

### 1. Arrêter l'ancienne construction automatique
La VM reconstruit déjà l'image toutes les 5 minutes (`/opt/gn/maj.sh`, hors du dépôt). Les deux ne doivent pas coexister : elle change le code et l'image sans sauvegarde. Trouver son minuteur puis le couper :

```sh
sudo systemctl list-timers --all
```
(ou `sudo crontab -l`). Puis `sudo systemctl disable --now NOM.timer`.

### 2. Clé de déploiement GitHub, en lecture seule
La clé est créée **sur le serveur** et n'en sort pas ; seule sa partie publique va sur GitHub.

```sh
sudo ssh-keygen -t ed25519 -N "" -C gamenight-serveur -f /root/.ssh/gamenight-deploy
sudo cat /root/.ssh/gamenight-deploy.pub
```
Sur GitHub : **Settings > Deploy keys > Add deploy key**, coller la ligne, **ne pas** cocher « Allow write access ». Puis, en remplaçant `PROPRIETAIRE/DEPOT` :

```sh
sudo git -C /opt/gn/depot remote set-url origin git@github.com:PROPRIETAIRE/DEPOT.git
sudo git -C /opt/gn/depot config core.sshCommand "ssh -i /root/.ssh/gamenight-deploy -o IdentitiesOnly=yes"
sudo git -C /opt/gn/depot fetch origin main
```
Au premier contact, `ssh` affiche l'empreinte de GitHub : la comparer à la [page officielle](https://docs.github.com/fr/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints) avant de répondre `yes`. Si git dit `dubious ownership` : `sudo git config --system --add safe.directory /opt/gn/depot` (il faut `--system` : le service n'a pas de dossier personnel).

### 3. Installer
`/opt/gn/sonde.env` doit déjà envoyer les alertes (guide, étapes 18 à 20).

```sh
sudo bash /opt/gn/depot/deploy/maj/installer.sh
```
Première mise à jour, à la main (l'application doit tourner) :

```sh
sudo bash /usr/local/lib/gamenight/maj.sh
```

### 4. Bouton Telegram (facultatif)
Envoyer un message au robot, puis lire son identifiant (le nombre après `"from":{"id":`). Le jeton reste hors de la ligne de commande :

```sh
sudo sh -c 'sed -n "s|^TELEGRAM_BOT_TOKEN=\(.*\)|url = https://api.telegram.org/bot\1/getUpdates|p" /opt/gn/sonde.env | curl -sS -K -'
```
Ajouter à `/opt/gn/sonde.env` la ligne `TELEGRAM_MAJ_UTILISATEUR=` suivie de ce nombre, puis :

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml --profile maj up -d telegram
```
Écrire `/maj` dans la conversation des alertes : le robot envoie un bouton « Mettre à jour », valable 10 minutes, une seule fois.

- Seul cet identifiant, dans la conversation `TELEGRAM_CHAT_ID`, est écouté. Sans identifiant valide, le conteneur refuse de démarrer.
- Aucune commande ni option ne vient de Telegram : l'appui crée `/opt/gn/demandes/mise-a-jour`, que `gamenight-maj.path` surveille. Le conteneur n'a ni Docker ni accès à l'application.
- Un robot n'est lu que par un seul programme : si un autre outil appelle déjà `getUpdates` (ou un webhook) avec ce jeton, créer un robot dédié aux alertes GameNight.

Couper : `sudo docker compose -f /opt/gn/depot/deploy/compose.yaml --profile maj stop telegram`.

### Après un changement de ces fichiers
L'alerte le signale. Relancer `installer.sh`, puis redémarrer le conteneur `telegram` (`restart telegram` au lieu de `up -d telegram`). Les tâches, la sonde et la sauvegarde se réinstallent comme aux étapes 91 à 94 du guide.

## En cas de problème
Journal : `sudo journalctl -u gamenight-maj.service -n 50 --no-pager` (lancement par le bouton).

### Migration en échec
L'ancienne application **continue de tourner**, mais une migration inachevée empêche tout **redémarrage** (`GAMENIGHT_MIGRATION_GATE=strict`, ancienne version comprise). Ne redémarrer ni le conteneur ni le serveur.

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm --no-deps app npx prisma migrate status
```
Envoyer le résultat à Claude. Après contrôle que rien n'est resté à moitié ([MIGRATIONS.md](MIGRATIONS.md)), et **seulement alors**, débloquer avec `… run --rm --no-deps app npx prisma migrate resolve --rolled-back NOM_DE_LA_MIGRATION`, puis corriger par une nouvelle migration dans `main`.

### Site en panne après un retour
Lire le journal de l'application (étape 32 du guide). La sauvegarde faite juste avant est nommée dans l'alerte ; la restaurer reste une décision humaine (« Remettre une sauvegarde » du guide).

### Coupure pendant une mise à jour
Relancer `maj.sh` : tant qu'une mise à jour n'a pas réussi, elle est reprise en entier.

## Neon à jour en secours
Ceci vaut **après la bascule**, quand la base du serveur fait foi et que Neon en est la copie.

**Le serveur migre, Neon suit par la copie.** `secours-miroir.sh` remplace tout le schéma `public` de Neon par celui du serveur, table `_prisma_migrations` comprise : il n'y a aucune migration à appliquer à la main sur Neon. Après une mise à jour avec migration, `maj.sh` efface `/opt/gn/sauvegardes/secours-etat` : le minuteur `gamenight-copie-secours` (s'il est installé) recopie à son passage suivant, secours en pause le temps de la copie. Vérifier : `sudo bash /opt/gn/depot/deploy/copie-secours.sh --verifier`.

**Ce qui peut casser : l'ordre avec « Migrations Production ».** Ce workflow migre Neon dès la fusion, et Vercel déploie le nouveau code ; le serveur, lui, n'a encore rien.
- La copie suivante (au plus tard 12 h après, tout de suite après une suppression de compte ou une exclusion) **remet Neon à l'ancien schéma**. Le secours tourne alors avec le nouveau code sur l'ancien schéma : pages en erreur (colonne absente), précisément quand on en a besoin. Cela dure jusqu'à la mise à jour du serveur et la copie suivante.
- **Règle : mettre le serveur à jour juste après chaque fusion qui porte une migration**, puis vérifier la copie.
- Si le serveur migre avant Neon (workflow en échec ou coupé), la copie apporte schéma et historique ; le workflow relancé répond ensuite « No pending migrations ».
- Si la migration échoue sur le serveur mais a réussi sur Neon, la copie ramène Neon à l'état du serveur : même effet que la première ligne.

Autre possibilité, **à décider par Maxime** (rien n'est changé ici) : après la bascule, désactiver le workflow et n'alimenter Neon que par la copie. Vercel déploierait alors le nouveau code avant que Neon ait le schéma ; avec `MIGRATION_GATE_ENFORCE=true`, ce déploiement est refusé et l'ancien reste servi, cohérent avec l'ancienne copie, mais il faut redéployer à la main après la copie.

Avant la bascule, rien de tout cela : Neon est la base du site et le workflow suffit.

## Non essayé
Docker réel (construction, `compose run`, retour par l'étiquette d'image), systemd (service, surveillance du fichier de demande), Telegram réel, clé de déploiement et copie vers Neon. Les tests (`src/lib/deploy-maj.test.ts`) utilisent un faux Docker et un faux serveur.
