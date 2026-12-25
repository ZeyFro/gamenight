# Outils du serveur maison (H01, H03, H05)

Rien n'est installé ni allumé par ces fichiers. Pas à pas : [GUIDE_JOUR_J.md](GUIDE_JOUR_J.md).

| Fichier | Rôle |
|---|---|
| `deploy/compose.yaml` | PostgreSQL local, application, outils, tunnel |
| `deploy/app-env.modele` | modèle de `/opt/gn/app.env`, sans valeur secrète |
| `deploy/copie-base.sh` | copie Neon vers la base du serveur |
| `deploy/essai-restauration.sh` | prouve qu'une sauvegarde se restaure |
| `deploy/essai-charge.mjs` | mémoire et temps de réponse, adresse locale seulement |
| `deploy/sonde/` | sonde et alerte Telegram |

Fichiers à créer sur le serveur, hors du dépôt, en droits 600 : `/opt/gn/base.env` (`POSTGRES_PASSWORD`, lettres et chiffres seulement), `app.env`, `copie.env` (`SOURCE_DATABASE_URL`, supprimé après la bascule), `sonde.env`, `tunnel.env` (`TUNNEL_TOKEN`).

## Copie de la base
- Essai par défaut. L'écriture exige `--executer` et la phrase exacte (`ECRIRE DANS gamenight`, ou `EFFACER ET ECRIRE DANS gamenight` avec `--remplacer`).
- La source est lue dans des transactions en lecture seule ; la base écrite doit être sur le serveur (`db` ou `127.0.0.1`).
- Avec `--remplacer`, le script refuse si une connexion est ouverte sur la base du serveur, puis en garde une sauvegarde `avant-remplacement-*.dump` avant de l'effacer. La remettre en place se fait avec Claude.
- L'adresse source doit être l'adresse directe (sans `-pooler`).
- Seul le schéma `public` est copié. Contrôles : lignes par table, séquences, nombre d'index et de contraintes. Si la source change pendant la copie, le script échoue.
- Le contenu des lignes n'est pas comparé une à une.
- Chaque copie et chaque essai laissent un fichier `.dump` dans `/opt/gn/sauvegardes` : il contient des données personnelles, et rien ne les supprime. À trier à la main.
- Version : `compose.yaml` installe PostgreSQL **18**, comme Neon. Les sommes de contrôle des données sont actives par défaut depuis la 18 ; la copie par `pg_dump` n'y change rien.
- Volume : monté sur `/var/lib/postgresql`, données dans `/var/lib/postgresql/18/docker` (emplacement officiel de l'image 18). Ne monte jamais le volume sur `…/data` : l'image 18 refuse de démarrer. `down -v` efface la base.
- `pg_dump` et `pg_restore` doivent avoir la même version majeure que la base écrite (le conteneur `outils` la garantit). Sinon les scripts refusent avant d'écrire. Le test de la CI, dont le client est plus récent que le serveur, prend les outils dans l'image `postgres` de la version du serveur.

## Sonde
Le service tourne sous l'utilisateur système `gamenight-sonde`, sans droits, à partir de la copie `/usr/local/lib/gamenight/sonde.sh` (à réinstaller après un changement du script).

Toutes les 2 minutes : santé de l'application (`/api/health`, ou la page d'accueil en essai `isolated`), disque, tâches en échec. Alerte après 2 passages ratés, rappel toutes les 6 h, message de retour après 2 passages bons. Un envoi Telegram raté est retenté.

**Limite** : la sonde vit sur le serveur. Courant coupé ou internet perdu : elle ne peut rien dire. Il faut en plus un moniteur extérieur.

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

## Ce qui n'est pas couvert
- La copie continue du serveur vers Neon (réplication).
- La sauvegarde automatique de la base : la sauvegarde nocturne de la machine virtuelle existe, `essai-restauration.sh` se lance à la main.
- `NEXT_PUBLIC_DISCORD_ACTIVITY_CLIENT_ID` est figée à la construction et l'image ne la reçoit pas : l'Activité Discord ne marcherait pas sur le serveur en l'état.
- La reconstruction automatique déjà en place dans `/opt/gn` n'utilise pas ce `compose.yaml` (elle est hors dépôt) : à raccorder, sans jamais lancer deux applications.
