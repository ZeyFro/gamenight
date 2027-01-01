# Outils du serveur maison (H01, H03, H05)

Rien n'est installé ni allumé par ces fichiers. Pas à pas : [GUIDE_JOUR_J.md](GUIDE_JOUR_J.md).

| Fichier | Rôle |
|---|---|
| `deploy/compose.yaml` | PostgreSQL local, application, outils, tunnel |
| `deploy/app-env.modele` | modèle de `/opt/gn/app.env`, sans valeur secrète |
| `deploy/copie-base.sh` | copie Neon vers la base du serveur |
| `deploy/essai-restauration.sh` | prouve qu'une sauvegarde se restaure |
| `deploy/restaurer.sh` | remet une sauvegarde dans la base du serveur (essai par défaut) |
| `deploy/sauvegarde.sh`, `deploy/sauvegarde/` | sauvegarde de la base chaque nuit et effacement des anciennes |
| `deploy/essai-charge.mjs` | mémoire et temps de réponse, adresse locale seulement |
| `deploy/sonde/` | sonde et alerte Telegram |
| `deploy/maj/` | mise à jour depuis `main` et bouton Telegram ([MISE_A_JOUR_SERVEUR.md](MISE_A_JOUR_SERVEUR.md)) |

Fichiers à créer sur le serveur, hors du dépôt, en droits 600 : `/opt/gn/base.env` (`POSTGRES_PASSWORD`, lettres et chiffres seulement), `app.env`, `copie.env` (`SOURCE_DATABASE_URL`, supprimé après la bascule), `sonde.env`, `tunnel.env` (`TUNNEL_TOKEN`).

## Copie de la base
- Essai par défaut. L'écriture exige `--executer` et la phrase exacte (`ECRIRE DANS gamenight`, ou `EFFACER ET ECRIRE DANS gamenight` avec `--remplacer`).
- La source est lue dans des transactions en lecture seule ; la base écrite doit être sur le serveur (`db` ou `127.0.0.1`).
- Avec `--remplacer`, le script refuse si l'application tourne (conteneur `app` en marche, même sans visiteur) ou si une connexion est ouverte sur la base du serveur, puis en garde une sauvegarde `avant-remplacement-*.dump` avant de l'effacer. La remettre en place : `restaurer.sh`.
- L'adresse source doit être l'adresse directe (sans `-pooler`).
- Seul le schéma `public` est copié. Contrôles : lignes par table, séquences, nombre d'index et de contraintes. Si la source change pendant la copie, le script échoue.
- Le contenu des lignes n'est pas comparé une à une.
- Chaque copie et chaque essai laissent un fichier `.dump` dans `/opt/gn/sauvegardes` : il contient des données personnelles. La sauvegarde planifiée les efface après 30 jours (voir « Sauvegarde planifiée »).
- Version : `compose.yaml` installe PostgreSQL **18**, comme Neon. Les sommes de contrôle des données sont actives par défaut depuis la 18 ; la copie par `pg_dump` n'y change rien.
- Volume : monté sur `/var/lib/postgresql`, données dans `/var/lib/postgresql/18/docker` (emplacement officiel de l'image 18). Ne monte jamais le volume sur `…/data` : l'image 18 refuse de démarrer. `down -v` efface la base.
- `pg_dump` et `pg_restore` doivent avoir la même version majeure que la base écrite (le conteneur `outils` la garantit). Sinon les scripts refusent avant d'écrire. Le test de la CI, dont le client est plus récent que le serveur, prend les outils dans l'image `postgres` de la version du serveur.

## Sauvegarde planifiée
Chaque nuit à 4 h 20 (heure de Paris), `gamenight-sauvegarde.timer` lance `sauvegarde.sh` dans le conteneur `outils`. Une nuit manquée (serveur éteint) est rattrapée au démarrage.
- La base est seulement lue. Le fichier `auto-<date>.dump` est relu en entier avant d'être gardé ; une base sans aucune table est refusée.
- **Images des membres** : une archive `images-*.tar` à chaque sauvegarde, gardée 7 jours. Remise en place : `docker compose -f deploy/compose.yaml run --rm -v gamenight_images:/cible outils -c 'tar -C /cible -xpf /sauvegardes/images-….tar'`.
- **Conservation : 30 jours.** Ensuite, tout fichier `.dump` du dossier est effacé (sauvegardes, copies de Neon, essais, `avant-remplacement-*`). `GN_CONSERVATION_JOURS` change la durée, 7 jours au moins. Pour garder un fichier plus longtemps, sors-le de ce dossier.
- Rien n'est effacé si la sauvegarde du jour échoue : la dernière réussie reste toujours. Les anciens fichiers restent alors au-delà de 30 jours tant que la panne dure ; la sonde signale l'échec (`gamenight-sauvegarde`).
- Un compte supprimé reste donc présent au plus 30 jours dans ces fichiers, et aussi longtemps que la sauvegarde de la machine virtuelle garde ses propres copies.
- Ces fichiers restent sur la VM : c'est la sauvegarde de la machine virtuelle qui les met ailleurs.

## Sonde
Le service tourne sous l'utilisateur système `gamenight-sonde`, sans droits, à partir de la copie `/usr/local/lib/gamenight/sonde.sh` (à réinstaller après un changement du script).

Toutes les 2 minutes : santé de l'application (`/api/health`, ou la page d'accueil en essai `isolated`), disque, tâches en échec. Alerte après 2 passages ratés, rappel toutes les 6 h (un problème nouveau est annoncé sans attendre), message de retour après 2 passages bons. Un envoi Telegram raté est retenté.

**Limite** : la sonde vit sur le serveur. Courant coupé ou internet perdu : elle ne peut rien dire. Il faut en plus un moniteur extérieur.

**Moniteur extérieur (battement).** Avec `SONDE_PING_URL` dans `sonde.env`, la sonde appelle cette adresse à chaque passage (toutes les 2 minutes). Avec healthchecks.io (offre gratuite) :
1. Créer un compte, puis un contrôle « GameNight » : période 2 minutes, délai de grâce 5 minutes.
2. Dans « Integrations », ajouter Telegram et suivre les étapes.
3. Copier l'adresse du contrôle dans `/opt/gn/sonde.env` (`SONDE_PING_URL=…`), sans la publier.
4. Réinstaller le script (`/usr/local/lib/gamenight/sonde.sh`), puis éteindre le serveur un quart d'heure pour vérifier que l'alerte arrive.

## Essai de charge du 24/12/2026
Application et base dans les conteneurs de `compose.yaml` (build de production, PostgreSQL 17, avant le passage à la 18), 5 pages (`/`, `/sessions`, `/bibliotheque`, `/tower`, `/profil`) avec un compte de recette, sorties internet coupées. Générateur lancé dans le conteneur de l'application.

| Visiteurs simultanés | Pages par seconde | Médiane | p99 |
|---|---|---|---|
| 1 | environ 14 | 56 à 88 ms | moins de 140 ms |
| 20 | environ 20 | 0,8 à 1,2 s | moins de 2 s |
| 50 | environ 20 | 2,4 à 3,2 s | jusqu'à 4,2 s |

Aucune réponse en erreur HTTP. Mémoire : application environ 160 Mio au repos, 530 à 560 Mio après charge ; PostgreSQL environ 200 Mio.

**Constat** : lors d'un premier essai sur une machine très chargée (charge 19 sur 4 cœurs), à 50 visiteurs, le journal a montré 8 erreurs Prisma « Unable to start a transaction in the given time » (P2028), avec des réponses restées en 200. Une partie d'une page a donc pu manquer. Non reproduit ensuite ; cause probable : les 10 connexions toutes prises. À surveiller.

**Limites de la mesure** : machine partagée de 4 cœurs (charge 2 à 7 pendant la série), pas le Z800 ; générateur sur la même machine ; base presque vide (377 lignes) ; pas d'images Blob, de services externes, de tunnel ni de HTTPS ; aucune action, aucun cron en parallèle. Des ordres de grandeur, pas une garantie. À refaire sur le serveur :

```sh
docker exec -i gamenight-app-1 node --input-type=module - --paralleles=20 < /opt/gn/depot/deploy/essai-charge.mjs
```
Sans `GN_COOKIE`, seules les pages visibles sans connexion sont mesurées.

## Plusieurs processus (28/12/2026)
Mesure sur le Z800 : accueil connecté, 20 personnes en même temps = 2,2 s en médiane, base à 12 % d'un cœur. Un seul processus Node n'utilise qu'un cœur pour dessiner les pages. `GAMENIGHT_PROCESSES=4` dans `/opt/gn/app.env` lance quatre processus derrière le même port (défaut 1, 8 au plus) : le premier seul porte les connexions permanentes à Discord, un processus tombé est relancé. Chacun a ses 10 connexions à la base, soit 40 sur les 100 de PostgreSQL. Les limites de débit en mémoire (`rate-limit.ts`) comptent par processus, comme par instance sur Vercel.

## Ce qui n'est pas couvert
- La copie continue du serveur vers Neon (réplication).
- L'essai de restauration automatique : `essai-restauration.sh` se lance à la main (recette écrite, jamais exécutée : [RECETTE_RESTAURATION_PANNE.md](RECETTE_RESTAURATION_PANNE.md)).
- La sonde ne voit pas une sauvegarde qui ne se lancerait plus du tout (minuteur arrêté) : seulement une sauvegarde qui échoue.
- `NEXT_PUBLIC_DISCORD_ACTIVITY_CLIENT_ID` est figée à la construction et l'image ne la reçoit pas : l'Activité Discord ne marcherait pas sur le serveur en l'état.
- La reconstruction automatique déjà en place dans `/opt/gn` n'utilise pas ce `compose.yaml` (elle est hors dépôt) : à couper avant d'installer `deploy/maj/`.
