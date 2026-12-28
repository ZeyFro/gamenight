# Guide du jour J : GameNight sur le serveur maison

Pour Maxime, avec Claude à côté. **Une commande à la fois.** Si tu ne vois pas ce qui est annoncé, arrête-toi et colle le message à Claude (sans mot de passe ni jeton).

Sauf mention contraire, les commandes se tapent dans un terminal de la VM Debian (par Tailscale). Ne fais jamais de capture d'écran d'un fichier de `/opt/gn`.

## Comment suivre ce guide
- Une étape à la fois, dans l'ordre. Chacune a une seule action, ce que tu dois voir, et quoi faire si ça échoue.
- Copie la commande en entier, colle-la dans le terminal (`Ctrl+Shift+V`), puis `Entrée`.
- `sudo` peut demander ton mot de passe : rien ne s'affiche pendant que tu le tapes, c'est normal.
- En cas de doute, ne tape rien de plus : s'arrêter ne casse rien.

## Ce qu'il faut savoir avant
- **Ne crée pas `/opt/gn/GO`.** L'ancien démarrage automatique lancerait une deuxième application. Ce guide utilise `deploy/compose.yaml`.
- Jamais deux bases qui écrivent : Vercel passe en lecture seule **avant** la copie finale, et y reste.
- Après la bascule, Neon n'est plus la base du site : c'est la copie du secours. Tant que la dernière partie du guide n'est pas faite, elle garde les données du jour J.
- La VM : **8 Go de RAM au moins** pour construire l'application (elle en a 18). La construction fixe elle-même la mémoire de Node à 4 Go.
- Le cache de construction Docker grossit à chaque mise à jour : il a atteint 86 Go, rempli le disque et fait échouer la sauvegarde. L'étape 87 le limite à 10 Go.
- Les parties 1 et 2 ne touchent pas à la production. La partie 3 se fait après le « GO » écrit de la session principale.
- Tant que Neon bloque la base (quota dépassé, jusqu'au 1er janvier), la copie des parties 2 et 3 ne peut pas lire la source. La partie 1 peut se faire avant.
- Prérequis : les PR du mode lecture seule et des lots 16 à 18 sont dans `main`, et Vercel a déployé la lecture seule.

## Partie 1 : préparer (quelques jours avant)

### 1. Vérifier Docker

```sh
sudo docker compose version
```

**Tu dois voir :** `Docker Compose version` suivi de `v2.24` ou plus (ou `v5…`).

**Si ça échoue :** `command not found` ou une version plus ancienne : n'installe rien, arrête-toi et colle le message à Claude.

### 2. Trouver la copie du code sur le serveur

```sh
sudo find /opt /srv /home /root -name gamenight-server.mjs -not -path '*/node_modules/*'
```

**Tu dois voir :** une ou plusieurs lignes qui finissent par `/scripts/gamenight-server.mjs`. Une seule : prends-la. Plusieurs : prends celle qui commence par `/opt/gn/`. Aucune, ou plusieurs lignes et pas exactement une sous `/opt/gn/` : arrête-toi et colle-les à Claude. Ce qui précède `/scripts/` dans la ligne choisie est le **dossier du code**.

**Si ça échoue :** rien ne s'affiche : attends une minute et relance la même commande. Toujours rien : arrête-toi.

### 3. Donner à ce dossier un nom fixe

```sh
sudo ln -sn DOSSIER_DU_CODE /opt/gn/depot
```

**Tu dois voir :** rien. Remplace `DOSSIER_DU_CODE` par le dossier trouvé. Saute cette étape si c'est déjà `/opt/gn/depot`.

**Si ça échoue :** `No such file or directory` : le dossier `/opt/gn` n'existe pas encore, tape `sudo mkdir -p /opt/gn` puis relance la commande. `File exists` : le nom est déjà pris, va à l'étape 4 ; si l'étape 5 échoue ensuite, arrête-toi.

### 4. Mettre le code à jour

```sh
sudo git -C /opt/gn/depot pull --ff-only
```

**Tu dois voir :** `Already up to date.` ou une liste de fichiers, sans `error` ni `fatal`.

**Si ça échoue :** `error` ou `fatal` : n'essaie aucune autre commande git, colle le message à Claude.

### 5. Vérifier que les outils sont là

```sh
ls /opt/gn/depot/deploy
```

**Tu dois voir :** `app-env.modele cloudflare compose.yaml copie-base.sh essai-charge.mjs essai-restauration.sh lib-base.sh restaurer.sh sauvegarde sauvegarde.sh sonde taches`.

**Si ça échoue :** un nom manque ou `No such file or directory` : le dossier n'est pas le bon ou pas à jour. Arrête-toi, ne continue pas.

### 6. Vérifier qu'aucune application ne tourne

```sh
sudo docker ps --format '{{.Names}} {{.Ports}}'
```

**Tu dois voir :** aucune ligne avec le port `3000`. Sinon, arrête-toi.

**Si ça échoue :** une ligne avec `3000` : une application tourne déjà. Ne l'arrête pas toi-même, colle la ligne à Claude.

### 7. Vérifier l'absence du fichier GO

```sh
sudo ls /opt/gn
```

**Tu dois voir :** `depot`, peut-être `app.env`, mais **pas** `GO`.

**Si ça échoue :** `GO` est présent : arrête-toi tout de suite et préviens Claude.

### 8. Installer curl

```sh
sudo apt-get install -y curl
```

**Tu dois voir :** `curl is already the newest version` ou une installation sans erreur.

**Si ça échoue :** `Could not resolve` ou `Unable to locate package` : lance `sudo apt-get update`, puis relance l'étape.

### 9. Créer le dossier des sauvegardes

```sh
sudo install -d -m 700 /opt/gn/sauvegardes
```

**Tu dois voir :** rien.

**Si ça échoue :** `Permission denied` : tu as oublié `sudo`. Relance la commande entière.

### 10. Vérifier qu'aucune ancienne base n'existe

**Le serveur utilise PostgreSQL 18, comme Neon.** Il n'y a rien à installer à la main : `deploy/compose.yaml` télécharge cette version, avec les outils de copie de la même version.

```sh
sudo docker volume ls -q --filter name=gamenight_donnees
```

**Tu dois voir :** rien. Une ligne `gamenight_donnees` veut dire qu'une base a déjà été créée (peut-être dans une autre version) : arrête-toi et envoie-la à Claude. Ne supprime jamais ce volume toi-même : c'est là que vit la base.

**Si ça échoue :** une ligne s'affiche : arrête-toi et envoie-la à Claude, ne supprime rien.

### 11. Créer le mot de passe de la base locale

```sh
sudo sh -c 'set -C; umask 077; printf "POSTGRES_PASSWORD=%s\n" "$(openssl rand -hex 24)" > /opt/gn/base.env'
```

**Tu dois voir :** rien. `cannot create /opt/gn/base.env: File exists` : il existe déjà, rien n'est écrasé. Garde-le.

**Si ça échoue :** `openssl: command not found` : arrête-toi. Si le fichier a été créé vide, ne continue pas sans Claude.

### 12. Créer le fichier de réglages de l'application

```sh
sudo sh -c 'set -C; umask 077; cat /opt/gn/depot/deploy/app-env.modele > /opt/gn/app.env'
```

**Tu dois voir :** rien. `cannot create … File exists` : il existe déjà, rien n'est écrasé. Garde-le et demande à Claude de le comparer au modèle avant l'étape 14.

**Si ça échoue :** `No such file or directory` : refais les étapes 3 à 5.

### 13. Lire le mot de passe de la base

```sh
sudo cat /opt/gn/base.env
```

**Tu dois voir :** `POSTGRES_PASSWORD=` suivi de 48 caractères. Il sert à l'étape suivante, nulle part ailleurs.

**Si ça échoue :** le fichier est vide ou la ligne n'a pas de suite : arrête-toi et préviens Claude (ne colle pas le mot de passe).

### 14. Remplir les réglages

Suis les commentaires du fichier (retire le `#` des lignes utilisées). Pour les essais : `GAMENIGHT_RUNTIME_MODE=isolated`, `TACHES_SERVEUR_ENABLED=false`, **sans** `BLOB_READ_WRITE_TOKEN` ni `SESSION_MEDIA_BLOB_TOKEN` (ils permettent de supprimer de vraies images). `AUTH_URL` est ta future adresse en `https`.

Une valeur masquée par Vercel se reprend chez son fournisseur (portail Discord, Steam…). Si `AUTH_SECRET` est illisible, un nouveau déconnectera tout le monde ; si les clés `WEB_PUSH_VAPID_*` le sont, les notifications seront à réactiver. Demande à Claude avant de décider.

```sh
sudo nano /opt/gn/app.env
```

**Tu dois voir :** l'éditeur. Pour enregistrer : `Ctrl+O`, `Entrée`, puis `Ctrl+X`.

**Si ça échoue :** tu t'es trompé et tu ne sais plus où : `Ctrl+X`, puis `N` pour sortir sans enregistrer, et recommence l'étape.

### 15. Relire les noms remplis, sans les valeurs

```sh
sudo grep -oE '^[A-Z0-9_]+=' /opt/gn/app.env
```

**Tu dois voir :** au moins `DATABASE_URL=`, `DATABASE_DRIVER=`, `AUTH_URL=`, `AUTH_SECRET=`, `GAMENIGHT_RUNTIME_MODE=`, `GAMENIGHT_MIGRATION_GATE=`, `CRON_SECRET=`, `HEALTH_CHECK_SECRET=` et les `DISCORD_…`.

**Si ça échoue :** un nom manque : reviens à l'étape 14 et retire le `#` devant sa ligne.

### 16. Construire l'application

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml build app
```

**Tu dois voir :** après plusieurs minutes, `Built`, sans `ERROR`. `heap out of memory` ou `no space left on device` : arrête-toi et envoie le message à Claude.

**Si ça échoue :** relance la commande une fois (coupure de réseau possible). Deux échecs : copie les 20 dernières lignes à Claude.

### 17. Démarrer la base

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d db
```

**Tu dois voir :** `Container gamenight-db-1 Started`. La base est dans le volume `gamenight_donnees` : recréer le conteneur la garde, `down -v` l'efface.

**Si ça échoue :** `port is already allocated` ou `error` : colle le message à Claude. Ne supprime aucun volume.

### 18. Créer le fichier des alertes Telegram

```sh
sudo sh -c 'set -C; umask 077; cat /opt/gn/depot/deploy/sonde/sonde-env.modele > /opt/gn/sonde.env'
```

**Tu dois voir :** rien. `cannot create … File exists` : il existe déjà, garde-le.

**Si ça échoue :** `No such file or directory` : refais les étapes 3 à 5.

### 19. Remplir les alertes Telegram

```sh
sudo nano /opt/gn/sonde.env
```

**Tu dois voir :** l'éditeur. Remplis le jeton du robot et le numéro de conversation.

**Si ça échoue :** tu n'as pas le jeton : crée le robot avec @BotFather sur Telegram, puis reviens ici.

### 20. Essayer l'alerte

```sh
sudo bash /opt/gn/depot/deploy/sonde/sonde.sh essai
```

**Tu dois voir :** `Message envoyé.` et le message sur ton téléphone.

**Si ça échoue :** `Échec de l'envoi` : envoie d'abord un message à ton robot sur Telegram, puis vérifie les deux valeurs (étape 19).

### 21. Créer le tunnel Cloudflare

Dans Cloudflare, ouvre **Zero Trust > Networks > Tunnels** et crée un tunnel nommé `gamenight`. Copie son jeton (la longue suite de caractères) dans ton gestionnaire de mots de passe : il sert à l'étape 25.

**Tu dois voir :** le tunnel créé, marqué inactif.

**Si ça échoue :** tu ne trouves pas le menu : Cloudflare l'a peut-être renommé. Arrête-toi et décris à Claude ce que tu vois.

### 22. Donner une adresse au tunnel

Dans ce tunnel, ajoute un nom public : ton domaine, vers le service `http://app:3000`.

**Tu dois voir :** ton domaine dans la liste des noms publics du tunnel.

**Si ça échoue :** `An A, AAAA, or CNAME record with that host already exists` : ne supprime rien, note le message et demande à Claude.

### 23. Fermer les tâches au monde extérieur

Dans Cloudflare, **Security > WAF**, crée une règle qui **bloque** les chemins commençant par `/api/cron` ou `/api/backfill`.

**Tu dois voir :** la règle dans la liste, activée.

**Si ça échoue :** la règle est refusée : envoie à Claude le message (l'offre gratuite permet quelques règles).

Les autres protections (débit, robots, attaque en cours) : [PROTECTION_ATTAQUES.md](PROTECTION_ATTAQUES.md).

### 24. Créer le fichier du tunnel

```sh
sudo sh -c 'set -C; umask 077; : > /opt/gn/tunnel.env'
```

**Tu dois voir :** rien. `cannot create … File exists` : il existe déjà, garde-le.

**Si ça échoue :** `Permission denied` : tu as oublié `sudo`. Relance la commande entière.

### 25. Y coller le jeton

```sh
sudo nano /opt/gn/tunnel.env
```

**Tu dois voir :** l'éditeur. Une seule ligne : `TUNNEL_TOKEN=` suivi du jeton.

**Si ça échoue :** tu as perdu le jeton : retourne dans le tunnel Cloudflare, il permet de le recopier.

## Partie 2 : répétition (sans toucher à la production)

### 26. Créer le fichier de la source

```sh
sudo sh -c 'set -C; umask 077; : > /opt/gn/copie.env'
```

**Tu dois voir :** rien. `cannot create … File exists` : il existe déjà, garde-le.

**Si ça échoue :** `Permission denied` : tu as oublié `sudo`. Relance la commande entière.

### 27. Y mettre l'adresse de Neon

Dans Neon, **Connect**, décoche **Connection pooling** (l'adresse ne doit pas contenir `-pooler`), et colle l'adresse entre apostrophes.

```sh
sudo nano /opt/gn/copie.env
```

**Tu dois voir :** l'éditeur. Une ligne : `SOURCE_DATABASE_URL=` suivi de l'adresse.

**Si ça échoue :** l'adresse contient `-pooler` : décoche **Connection pooling** dans Neon et recopie-la.

### 28. Essai de copie (n'écrit rien)

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/copie-base.sh
```

**Tu dois voir :** `Source : … lecture seule` avec un nombre de tables et de lignes, puis `ESSAI : rien n'a été écrit`.

**Si ça échoue :** `REFUS` ou une erreur de connexion : vérifie l'adresse (étape 27). Neon bloqué par son quota : reprends le mois suivant.

### 29. Copie d'essai

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/copie-base.sh --executer --confirmation="ECRIRE DANS gamenight"
```

**Tu dois voir :** `CONTRÔLES OK`. Un message `REFUS` n'a rien écrit : envoie-le à Claude. Pour refaire la répétition, arrête l'application, puis ajoute `--remplacer` et la phrase que le script indique. Si `la source a changé` : quelqu'un utilisait le site, c'est normal à ce stade, continue. Si `la cible diffère` : arrête-toi.

**Si ça échoue :** relis le message : `REFUS` n'a rien écrit. Envoie-le à Claude avant tout nouvel essai.

### 30. Prouver que la sauvegarde se restaure

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/essai-restauration.sh --executer --confirmation="TESTER LA RESTAURATION"
```

**Tu dois voir :** `RESTAURATION OK`.

**Si ça échoue :** pas de `RESTAURATION OK` : ne continue pas, sans sauvegarde prouvée il n'y a pas de bascule.

### 31. Démarrer l'application en essai

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d app
```

**Tu dois voir :** `Container gamenight-app-1 Started`.

**Si ça échoue :** `error` : lis le journal (étape 32) et envoie-le à Claude.

### 32. Lire son journal

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml logs --tail 20 app
```

**Tu dois voir :** `[migration-gate] Schéma à jour`, sans `failed to start`.

**Si ça échoue :** `failed to start` ou une migration manquante : arrête-toi et envoie le journal à Claude.

### 33. Ouvrir la page d'accueil

```sh
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/
```

**Tu dois voir :** `200`.

**Si ça échoue :** `000` : l'application démarre encore, attends 30 secondes et relance. Autre chose que `200` après 2 minutes : étape 32.

### 34. Mesurer la charge

```sh
sudo sh -c 'docker exec -i gamenight-app-1 node --input-type=module - --paralleles=20 < /opt/gn/depot/deploy/essai-charge.mjs'
```

**Tu dois voir :** un tableau, des statuts `200`, une ligne `total`. Envoie-le à Claude.

**Si ça échoue :** des statuts autres que `200` : envoie le tableau à Claude, n'avance pas.

### 35. Arrêter l'application d'essai

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml stop app
```

**Tu dois voir :** `Container gamenight-app-1 Stopped`.

**Si ça échoue :** le conteneur ne s'arrête pas : attends une minute et relance la même commande.

## Partie 3 : le jour J

Préviens le groupe : le site sera en pause. Ne commence qu'avec le « GO » écrit.

### 36. Mettre Vercel en lecture seule

Dans Vercel, **Settings > Environment Variables**, ajoute `READ_ONLY_MODE` = `true` (Production).

**Tu dois voir :** `READ_ONLY_MODE` dans la liste des variables.

**Si ça échoue :** tu ne vois pas **Environment Variables** : tu n'es pas dans le bon projet Vercel. Ne change rien ailleurs.

### 37. Redéployer Vercel

Dans Vercel, onglet **Deployments**, ouvre le menu du dernier déploiement de production et choisis **Redeploy**. Quand il est **Ready**, attends encore 5 minutes.

**Tu dois voir :** sur le site actuel, le bandeau « GameNight est en pause, retour bientôt. »

**Si ça échoue :** pas de bandeau après 10 minutes : vérifie la variable (`true`, en minuscules, Production) et redéploie. Sans bandeau, ne fais pas la suite.

### 38. Couper les tâches de cron-job.org

Sur cron-job.org, désactive toutes les tâches GameNight.

**Tu dois voir :** toutes les tâches GameNight désactivées.

**Si ça échoue :** une tâche reste active : désactive-la une par une ; la copie finale ne doit pas commencer avant.

### 39. Couper la tâche planifiée de GitHub

Sur GitHub, **Settings > Secrets and variables > Actions > Variables**, mets `TOWER_TEAM_DAILY_ENABLED` à `false`.

**Tu dois voir :** `TOWER_TEAM_DAILY_ENABLED` à `false`.

**Si ça échoue :** la variable n'existe pas : la tâche est déjà éteinte, continue.

### 40. Copie finale

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/copie-base.sh --executer --remplacer --confirmation="EFFACER ET ECRIRE DANS gamenight"
```

**Tu dois voir :** `Ancienne base du serveur enregistrée avant effacement`, puis `CONTRÔLES OK`. Tout `ÉCHEC` ou `REFUS` : arrête-toi et fais le retour arrière A.

**Si ça échoue :** `l'application tourne` : refais l'étape 35 et relance. Autre `ÉCHEC` ou `REFUS` : retour arrière A.

Le script refuse d'effacer la base tant que l'application tourne, même sans aucun visiteur (`l'application tourne` : refais l'étape 35, puis relance), ou tant qu'une connexion est ouverte sur la base. Il ne sait pas que la bascule a eu lieu : application arrêtée après l'étape 43, il accepterait. La vraie protection reste l'étape 42.

**Ne relance jamais cette copie après l'étape 43** : elle remplacerait ce que les membres ont écrit par l'ancienne base de Neon.

### 41. Sauvegarder et vérifier la copie finale

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/essai-restauration.sh --executer --confirmation="TESTER LA RESTAURATION"
```

**Tu dois voir :** `RESTAURATION OK … Identique à la base du serveur.`

**Si ça échoue :** pas de `RESTAURATION OK` : retour arrière A.

### 42. Effacer l'adresse de Neon du serveur

```sh
sudo rm /opt/gn/copie.env
```

**Tu dois voir :** rien. La copie finale ne peut plus être relancée.

**Si ça échoue :** `No such file` : le fichier est déjà effacé, continue.

### 43. Passer en mode principal

Mets `GAMENIGHT_RUNTIME_MODE=primary` et `TACHES_SERVEUR_ENABLED=true`, ajoute les deux jetons d'images (`BLOB_READ_WRITE_TOKEN`, `SESSION_MEDIA_BLOB_TOKEN`). `READ_ONLY_MODE` ne doit **pas** être à `true` ici.

```sh
sudo nano /opt/gn/app.env
```

**Tu dois voir :** l'éditeur.

**Si ça échoue :** tu hésites sur une valeur : n'invente rien, sors sans enregistrer (`Ctrl+X`, `N`) et demande à Claude.

### 44. Démarrer l'application

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d app
```

**Tu dois voir :** `Container gamenight-app-1 Started`.

**Si ça échoue :** `error` : lis le journal (commande de l'étape 32). Si tu ne comprends pas, retour arrière A.

### 45. Contrôler la santé (application et base)

```sh
sudo bash /opt/gn/depot/deploy/sonde/sonde.sh
```

**Tu dois voir :** `sonde : tout va bien`. Attends 30 secondes et relance si l'application démarre encore.

**Si ça échoue :** la sonde signale un problème après 2 minutes : lis le journal (étape 32), puis retour arrière A.

### 46. Ouvrir le tunnel

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d tunnel
```

**Tu dois voir :** `Container gamenight-tunnel-1 Started`.

**Si ça échoue :** `TUNNEL_TOKEN` manquant ou `error` : revois l'étape 25.

### 47. Vérifier le tunnel

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml logs --tail 20 tunnel
```

**Tu dois voir :** `Registered tunnel connection`.

**Si ça échoue :** `Unauthorized` ou rien après une minute : le jeton est mauvais, revois l'étape 25 puis relance l'étape 46.

### 48. Vérifier que les tâches sont fermées à l'extérieur

```sh
curl -s -o /dev/null -w '%{http_code}\n' https://TON_DOMAINE/api/cron/reminders
```

**Tu dois voir :** `403` (règle Cloudflare). Remplace `TON_DOMAINE`. Un `401` : la règle manque.

**Si ça échoue :** `401` : la règle de l'étape 23 manque ou n'est pas activée. `000` : ton domaine n'est pas encore actif, attends quelques minutes.

### 49. Ajouter l'adresse de connexion Discord

Portail développeur Discord, **OAuth2 > Redirects** : **ajoute** `https://TON_DOMAINE/api/auth/callback/discord` (garde l'ancienne) et enregistre.

**Tu dois voir :** l'adresse enregistrée.

**Si ça échoue :** Discord refuse l'adresse : vérifie qu'elle commence par `https://`, sans espace, et finit par `/discord`.

### 50. Noter les adresses Discord actuelles

Pour le retour arrière, recopie dans une note deux adresses actuelles : **Interactions Endpoint URL** (page **General Information**) et **Endpoint URL** (page **Webhooks**, si elle est remplie).

**Tu dois voir :** les adresses dans ta note.

**Si ça échoue :** un champ est vide : note « vide », c'est normal pour les webhooks.

### 51. Te connecter depuis ton téléphone (en 4G)

Ouvre `https://TON_DOMAINE` et connecte-toi avec Discord. **Si ça ne marche pas, fais le retour arrière A** avant d'aller plus loin.

**Tu dois voir :** tes soirées, ta bibliothèque et ton profil, comme avant.

**Si ça échoue :** page d'erreur ou connexion refusée : retour arrière A, puis envoie une capture (sans adresse secrète) à Claude.

### 52. Envoyer les commandes Discord vers le serveur

Dans **General Information > Interactions Endpoint URL**, mets `https://TON_DOMAINE/api/discord/interactions` et enregistre.

**Tu dois voir :** Discord accepte l'enregistrement, et `/aide` répond.

**Si ça échoue :** Discord refuse : attends une minute et réessaie ; encore refusé, garde l'ancienne adresse et fais le retour arrière A.

### 53. Envoyer les événements Discord vers le serveur

Seulement si **Webhooks > Endpoint URL** était rempli : mets `https://TON_DOMAINE/api/discord/webhook-events` et enregistre. Sinon, saute cette étape.

**Tu dois voir :** Discord accepte l'enregistrement.

**Si ça échoue :** Discord refuse : remets l'adresse notée à l'étape 50 et préviens Claude.

> **Point de non-retour.** Dès que les membres utilisent le serveur, ce qu'ils écrivent n'existe que sur lui.

### 54. Installer les tâches planifiées

```sh
sudo bash /opt/gn/depot/deploy/taches/minuteurs.sh installer
```

**Tu dois voir :** `Minuteurs installés.`

**Si ça échoue :** `Permission denied` ou `No such file` : vérifie le `sudo` et l'étape 3.

### 55. Voir les horaires

```sh
sudo bash /opt/gn/depot/deploy/taches/minuteurs.sh etat
```

**Tu dois voir :** des lignes `gamenight-tache@…timer` avec une prochaine heure.

**Si ça échoue :** aucune ligne : relance l'étape 54.

### 56. Lancer une tâche à la main

```sh
sudo systemctl start gamenight-tache@reminders.service
```

**Tu dois voir :** rien.

**Si ça échoue :** `failed` : lis le résultat avec l'étape suivante.

### 57. Lire son résultat

```sh
sudo journalctl -u gamenight-tache@reminders.service -n 5 --no-pager
```

**Tu dois voir :** `reminders : 200 en … s`.

**Si ça échoue :** un code autre que `200` : envoie la ligne à Claude. `401` : `CRON_SECRET` est faux dans `app.env`.

### 58. Créer l'utilisateur de la sonde

```sh
sudo useradd --system --no-create-home --shell /usr/sbin/nologin gamenight-sonde
```

**Tu dois voir :** rien. `already exists` : continue.

**Si ça échoue :** `Permission denied` : tu as oublié `sudo`.

### 59. Copier la sonde hors du dépôt

```sh
sudo install -D -m 755 /opt/gn/depot/deploy/sonde/sonde.sh /usr/local/lib/gamenight/sonde.sh
```

**Tu dois voir :** rien.

**Si ça échoue :** `No such file` : vérifie l'étape 3, puis relance.

### 60. Installer le service de la sonde

```sh
sudo install -m 644 /opt/gn/depot/deploy/sonde/gamenight-sonde.service /etc/systemd/system/
```

**Tu dois voir :** rien.

**Si ça échoue :** `No such file` : vérifie que tu as copié la commande en entier.

### 61. Installer son horaire

```sh
sudo install -m 644 /opt/gn/depot/deploy/sonde/gamenight-sonde.timer /etc/systemd/system/
```

**Tu dois voir :** rien.

**Si ça échoue :** `No such file` : vérifie que tu as copié la commande en entier.

### 62. Recharger systemd

```sh
sudo systemctl daemon-reload
```

**Tu dois voir :** rien.

**Si ça échoue :** une erreur s'affiche : envoie-la à Claude avant d'activer quoi que ce soit.

### 63. Activer la sonde

```sh
sudo systemctl enable --now gamenight-sonde.timer
```

**Tu dois voir :** `Created symlink …`.

**Si ça échoue :** `Unit not found` : refais les étapes 60 à 62.

### 64. Installer la sauvegarde de la base

Chaque nuit à 4 h 20, la base du serveur est sauvegardée dans `/opt/gn/sauvegardes`. Ces fichiers contiennent des **données personnelles** : après **30 jours**, tout fichier `.dump` de ce dossier est effacé, sauf si les sauvegardes échouent (dans ce cas rien n'est effacé).

```sh
sudo install -m 644 /opt/gn/depot/deploy/sauvegarde/gamenight-sauvegarde.service /opt/gn/depot/deploy/sauvegarde/gamenight-sauvegarde.timer /etc/systemd/system/
```

**Tu dois voir :** rien.

**Si ça échoue :** `No such file` : vérifie que tu as copié la ligne en entier (elle est longue).

### 65. Recharger systemd

```sh
sudo systemctl daemon-reload
```

**Tu dois voir :** rien.

**Si ça échoue :** une erreur s'affiche : envoie-la à Claude.

### 66. Faire une première sauvegarde

```sh
sudo systemctl start gamenight-sauvegarde.service
```

**Tu dois voir :** rien. Un message `failed` : lis le résultat avec l'étape suivante et envoie-le à Claude.

**Si ça échoue :** `failed` : passe à l'étape 67 et envoie le résultat à Claude. N'active pas l'étape 68.

### 67. Lire son résultat

```sh
sudo journalctl -u gamenight-sauvegarde.service -n 8 --no-pager
```

**Tu dois voir :** `Sauvegarde OK : /sauvegardes/auto-…`.

**Si ça échoue :** pas de `Sauvegarde OK` : n'active pas l'étape 68, envoie les lignes à Claude.

### 68. Activer la sauvegarde de chaque nuit

```sh
sudo systemctl enable --now gamenight-sauvegarde.timer
```

**Tu dois voir :** `Created symlink …`.

**Si ça échoue :** `Unit not found` : refais les étapes 64 et 65.

### 69. Ajouter le moniteur extérieur

Dans un service de surveillance extérieur, ajoute `https://TON_DOMAINE/api/health` avec l'en-tête `Authorization: Bearer` suivi de ton `HEALTH_CHECK_SECRET`. Lui seul préviendra si le serveur est éteint.

**Tu dois voir :** le moniteur au vert.

**Si ça échoue :** le moniteur est rouge : vérifie l'en-tête `Authorization: Bearer …` (un espace après `Bearer`).
Laisse `READ_ONLY_MODE=true` sur Vercel : c'est le secours en lecture seule.

## Vérifications du lendemain

### 70. Tâches en échec

```sh
systemctl list-units --state=failed 'gamenight-tache@*'
```

**Tu dois voir :** `0 loaded units listed`.

**Si ça échoue :** une tâche est listée : note son nom et lis son résultat comme à l'étape 57.

### 71. Place sur le disque

```sh
df -h /
```

**Tu dois voir :** `Use%` sous `85%`.

**Si ça échoue :** `85%` ou plus : lance l'étape 87, puis préviens Claude.

## Retour arrière

### A. Avant que les membres n'utilisent le serveur (rien n'est perdu)

**Des messages Discord peuvent arriver deux fois.** Les notifications qui attendaient au moment de la copie ont pu partir du serveur (étape 44) ; elles attendent toujours dans Neon et repartiront de Vercel. Préviens le groupe avant de réouvrir Vercel.

### 72. Retirer les tâches

```sh
sudo bash /opt/gn/depot/deploy/taches/minuteurs.sh retirer
```

**Tu dois voir :** `Minuteurs retirés.`

**Si ça échoue :** `No such file` : vérifie le chemin ; les tâches n'étaient peut-être pas installées.

### 73. Arrêter le tunnel et l'application

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml stop tunnel app
```

**Tu dois voir :** les deux conteneurs `Stopped`. La base reste en place.

**Si ça échoue :** un conteneur ne s'arrête pas : attends une minute et relance.

### 74. Réouvrir Vercel

Si la copie vers le secours a été installée (étape 109), coupe-la d'abord : `sudo systemctl disable --now gamenight-copie-secours.timer`.

Dans Vercel, **Settings > Environment Variables**, supprime `READ_ONLY_MODE`. Discord refuse l'adresse de Vercel tant qu'il est en pause.

**Tu dois voir :** la variable absente de la liste.

**Si ça échoue :** tu ne trouves pas la variable : vérifie que tu es dans le bon projet Vercel.

### 75. Redéployer Vercel sans la pause

Onglet **Deployments**, menu du dernier déploiement de production, **Redeploy**. Attends qu'il soit **Ready**.

**Tu dois voir :** le site sans bandeau.

**Si ça échoue :** le bandeau reste : la variable existe encore (autre environnement ?) ou le redéploiement n'est pas fini.

### 76. Remettre Discord comme avant

Dans le portail Discord, remets les deux adresses notées (Vercel).

**Tu dois voir :** les anciennes adresses enregistrées. Pour recommencer un autre jour, reprends aux étapes 26 et 27 (l'adresse de Neon a été effacée).

**Si ça échoue :** Discord refuse : attends que Vercel soit **Ready** sans bandeau, puis réessaie.

### 77. Relancer les anciens planificateurs

Sur cron-job.org, réactive les tâches GameNight.

**Tu dois voir :** les tâches actives.

**Si ça échoue :** une tâche reste en erreur : note-la et préviens Claude, les autres peuvent continuer.

### 78. Relancer la tâche planifiée de GitHub

Sur GitHub, **Settings > Secrets and variables > Actions > Variables**, remets `TOWER_TEAM_DAILY_ENABLED` à `true`.

**Tu dois voir :** la variable à `true`.

**Si ça échoue :** la variable n'existe pas : ne la crée pas, préviens Claude.

### 79. Remettre le serveur en mode essai

```sh
sudo nano /opt/gn/app.env
```

**Tu dois voir :** l'éditeur. Remets `GAMENIGHT_RUNTIME_MODE=isolated` et `TACHES_SERVEUR_ENABLED=false`, et retire les deux jetons d'images.

**Si ça échoue :** tu hésites : sors sans enregistrer (`Ctrl+X`, `N`) et demande à Claude.

### 80. Couper la sonde, si tu l'avais activée

```sh
sudo systemctl disable --now gamenight-sonde.timer
```

**Tu dois voir :** `Removed …` ; un message `does not exist` veut dire qu'il n'y avait rien à couper.

**Si ça échoue :** autre message que ceux annoncés : envoie-le à Claude.

### 81. Couper la sauvegarde, si tu l'avais activée

```sh
sudo systemctl disable --now gamenight-sauvegarde.timer
```

**Tu dois voir :** `Removed …` ; un message `does not exist` veut dire qu'il n'y avait rien à couper.

**Si ça échoue :** autre message que ceux annoncés : envoie-le à Claude.

### B. Après utilisation du serveur

Revenir à Vercel ferait perdre tout ce qui a été écrit depuis la bascule, et aucun script ne recopie vers Neon. **Ne le fais pas seul.** Si la copie vers le secours est installée, coupe-la d'abord : `sudo systemctl disable --now gamenight-copie-secours.timer`. Fige la situation avec les trois étapes ci-dessous, puis appelle la session principale.

### 82. Ouvrir les réglages

```sh
sudo nano /opt/gn/app.env
```

**Tu dois voir :** l'éditeur. Ajoute la ligne `READ_ONLY_MODE=true`.

**Si ça échoue :** l'éditeur ne s'ouvre pas : vérifie le `sudo`, puis appelle la session principale.

### 83. Appliquer la pause

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d app
```

**Tu dois voir :** `Started`, puis le bandeau de pause sur le site.

**Si ça échoue :** pas de bandeau après 2 minutes : arrête l'application (étape 35) pour figer les données, puis appelle la session principale.

### 84. Sauvegarder la base du serveur

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/essai-restauration.sh --executer --confirmation="TESTER LA RESTAURATION"
```

**Tu dois voir :** `Sauvegarde : /sauvegardes/…` puis `RESTAURATION OK`. Note le nom du fichier : il est dans `/opt/gn/sauvegardes`.

**Si ça échoue :** pas de `RESTAURATION OK` : ne supprime rien et appelle la session principale.

## Plus tard : installer une nouvelle version

GitHub ne met à jour que Neon : la base du serveur se met à jour ici, dans cet ordre.

Une fois installé, `deploy/maj/maj.sh` fait les étapes 85 à 90 seul, avec retour à la version précédente en cas d'échec : [MISE_A_JOUR_SERVEUR.md](MISE_A_JOUR_SERVEUR.md).

### 85. Récupérer le code

```sh
sudo git -C /opt/gn/depot pull --ff-only
```

**Tu dois voir :** la liste des fichiers changés.

**Si ça échoue :** `error` ou `fatal` : arrête-toi, l'ancienne version continue de tourner.

### 86. Construire

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml build app
```

**Tu dois voir :** `Built`.

**Si ça échoue :** `ERROR` : arrête-toi, l'ancienne version continue de tourner. Envoie le message à Claude.

### 87. Limiter le cache de construction

```sh
sudo docker builder prune -af --max-used-space 10GB
```

**Tu dois voir :** une ligne `Total:` avec la place libérée (`0B` s'il n'y avait rien à retirer). `unknown flag: --max-used-space` : ce Docker utilise l'ancien nom ; lance `sudo docker builder prune -af --keep-storage 10GB`. La mise à jour automatique du serveur (`/opt/gn/maj.sh`, hors du dépôt) limite aussi ce cache à 10 Go. La base et ses sauvegardes ne sont pas touchées.

**Si ça échoue :** `unknown flag` : saute l'étape et préviens Claude.

### 88. Sauvegarder avant de toucher à la base

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/essai-restauration.sh --executer --confirmation="TESTER LA RESTAURATION"
```

**Tu dois voir :** `RESTAURATION OK`.

**Si ça échoue :** pas de `RESTAURATION OK` : n'applique pas les migrations.

### 89. Appliquer les migrations

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm app npx prisma migrate deploy
```

**Tu dois voir :** `All migrations have been successfully applied.` ou `No pending migrations to apply.` (des lignes `npm notice` peuvent suivre).

**Si ça échoue :** `error` : ne redémarre pas l'application, envoie le message à Claude.

### 90. Redémarrer

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d app
```

**Tu dois voir :** `Started` (ou `Running` si rien n'a changé).

**Si ça échoue :** le site ne répond plus : lis le journal (étape 32) et envoie-le à Claude.

### 91. Réinstaller les tâches planifiées

```sh
sudo bash /opt/gn/depot/deploy/taches/minuteurs.sh installer
```

**Tu dois voir :** `Minuteurs installés.`

**Si ça échoue :** `Permission denied` : tu as oublié `sudo`.

### 92. Réinstaller la sonde

```sh
sudo install -m 755 /opt/gn/depot/deploy/sonde/sonde.sh /usr/local/lib/gamenight/sonde.sh
```

**Tu dois voir :** rien.

**Si ça échoue :** `No such file` : vérifie l'étape 3.

### 93. Réinstaller la sauvegarde

```sh
sudo install -m 644 /opt/gn/depot/deploy/sauvegarde/gamenight-sauvegarde.service /opt/gn/depot/deploy/sauvegarde/gamenight-sauvegarde.timer /etc/systemd/system/
```

**Tu dois voir :** rien.

**Si ça échoue :** `No such file` : vérifie que tu as copié la ligne en entier.

### 94. Recharger systemd

```sh
sudo systemctl daemon-reload
```

**Tu dois voir :** rien.

**Si ça échoue :** une erreur s'affiche : envoie-la à Claude.

## Remettre une sauvegarde (base perdue ou abîmée)

Seulement si les données sont perdues ou abîmées. Les sauvegardes sont dans `/opt/gn/sauvegardes`, une par nuit, gardées 30 jours. Des notifications Discord déjà parties après la sauvegarde choisie peuvent repartir une deuxième fois.

### 95. Arrêter l'application

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml stop app
```

**Tu dois voir :** `Stopped`. Le site est en panne le temps de la restauration.

**Si ça échoue :** le conteneur ne s'arrête pas : attends une minute et relance.

### 96. Vérifier que la base tourne

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d db
```

**Tu dois voir :** `Started` ou `Running`.

**Si ça échoue :** `error` : envoie le message à Claude. Ne supprime aucun volume.

### 97. Voir les sauvegardes

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/restaurer.sh
```

**Tu dois voir :** une liste datée, la plus récente en dernier. Note le nom complet de celle d'avant le problème.

**Si ça échoue :** la liste est vide : il n'y a rien à restaurer ici, appelle la session principale (la copie de la machine virtuelle en contient peut-être).

### 98. Essayer la restauration (n'écrit rien)

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/restaurer.sh --fichier=FICHIER_CHOISI
```

**Tu dois voir :** `ESSAI : rien n'a été écrit`. Remplace `FICHIER_CHOISI` par le nom noté, qui commence par `/sauvegardes/`.

**Si ça échoue :** `abîmée ou incomplète` : prends la sauvegarde précédente dans la liste.

### 99. Vérifier la place libre

```sh
df -h /
```

**Tu dois voir :** la colonne `Avail` (place libre) au moins égale à la `Place libre nécessaire` annoncée à l'étape 98.

**Si ça échoue :** il manque de la place : ne lance pas l'étape suivante, envoie les deux chiffres à Claude.

### 100. Restaurer pour de vrai

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/restaurer.sh --fichier=FICHIER_CHOISI --executer --confirmation="REMPLACER gamenight"
```

**Tu dois voir :** `BASE RESTAURÉE`. La base d'avant est gardée dans un fichier `avant-restauration-…`.

**Si ça échoue :** `REFUS` ou `ÉCHEC` : la base actuelle n'a pas été touchée. Pour toute autre erreur, ne relance rien. Dans les deux cas, envoie tout le message à Claude.

### 101. Mettre la base à la version du code

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm app npx prisma migrate deploy
```

**Tu dois voir :** `All migrations have been successfully applied.` ou `No pending migrations to apply.`

**Si ça échoue :** `error` : ne redémarre pas l'application, envoie le message à Claude.

### 102. Redémarrer l'application

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d app
```

**Tu dois voir :** `Started`. Ce qui a été écrit après la sauvegarde choisie est perdu : préviens le groupe.

**Si ça échoue :** le site ne répond pas après 2 minutes : lis le journal (étape 32) et envoie-le à Claude.

## Plus tard : la bascule automatique vers Vercel

Seulement quand le serveur maison tourne bien depuis quelques jours. Ce qu'elle fait et ses limites : [BASCULE_CLOUDFLARE.md](BASCULE_CLOUDFLARE.md). Pour l'éteindre à tout moment : supprime la route, ou mets `BASCULE_ENABLED` à `false`.

### 103. Vérifier la pause de Vercel

```sh
curl -sI https://ADRESSE.vercel.app/favicon.ico
```

**Tu dois voir :** une ligne `x-gn-lecture-seule: 1`. Remplace `ADRESSE.vercel.app` par l'adresse Vercel du site.

**Si ça échoue :** pas cette ligne : `READ_ONLY_MODE=true` manque sur Vercel, ou Vercel n'a pas été redéployé depuis. Arrête-toi : la bascule n'enverrait rien à Vercel.

Avant le Worker, le serveur doit recopier sa base vers le secours : sans cela, un compte supprimé ou exclu y resterait, et la bascule n'en montre aucune page. **Cette copie efface puis remplace la base de Neon** ; à ne faire qu'après le jour J, avec Vercel en pause.

### 104. Créer le fichier du secours

```sh
sudo sh -c 'set -C; umask 077; : > /opt/gn/secours.env'
```

**Tu dois voir :** rien. `cannot create … File exists` : il existe déjà, garde-le.

**Si ça échoue :** `Permission denied` : tu as oublié `sudo`. Relance la commande entière.

### 105. Y mettre les deux adresses

Deux lignes : `SECOURS_URL=` suivi de l'adresse `https://….vercel.app`, et `SECOURS_DATABASE_URL=` suivi, entre apostrophes, de l'adresse **directe** de Neon (**Connect**, **Connection pooling** décoché).

```sh
sudo nano /opt/gn/secours.env
```

**Tu dois voir :** l'éditeur, puis les deux lignes enregistrées.

**Si ça échoue :** l'adresse contient `-pooler` : décoche **Connection pooling** dans Neon et recopie-la.

### 106. Demander la phrase de confirmation

```sh
sudo bash /opt/gn/depot/deploy/copie-secours.sh --premiere
```

**Tu dois voir :** `REFUS : confirmation attendue : --confirmation="ECRASER …/…"`. Rien n'a été écrit. Vérifie que l'adresse affichée est bien celle de Neon.

**Si ça échoue :** `n'annonce pas la lecture seule` : refais l'étape 103. Autre `REFUS` : envoie-le à Claude.

### 107. Faire la première copie

Recopie la phrase exacte affichée à l'étape précédente à la place de `HOTE/BASE`.

```sh
sudo bash /opt/gn/depot/deploy/copie-secours.sh --premiere --confirmation="ECRASER HOTE/BASE"
```

**Tu dois voir :** `SECOURS À JOUR`, avec le nombre de comptes.

**Si ça échoue :** ne continue pas : sans cette copie la bascule reste en pause. Envoie le message à Claude.

### 108. Installer la copie automatique

```sh
sudo install -m 644 /opt/gn/depot/deploy/secours/gamenight-copie-secours.service /opt/gn/depot/deploy/secours/gamenight-copie-secours.timer /etc/systemd/system/
```

**Tu dois voir :** rien.

**Si ça échoue :** `No such file` : mets le code à jour (étape 4).

### 109. Activer la copie automatique

```sh
sudo systemctl enable --now gamenight-copie-secours.timer
```

**Tu dois voir :** `Created symlink …`.

**Si ça échoue :** `does not exist` : refais l'étape 108, puis `sudo systemctl daemon-reload`.

### 110. Vérifier ce que le secours annonce

```sh
sudo bash /opt/gn/depot/deploy/copie-secours.sh --verifier
```

**Tu dois voir :** `{"copie":"…"}` avec la date de l'étape 107 ou plus récente (heure UTC).

**Si ça échoue :** `{"copie":null}` ou une erreur `401`/`503` (le `HEALTH_CHECK_SECRET` de `/opt/gn/app.env` doit être celui de Vercel) ou `404` : Vercel n'a pas la dernière version ou la copie a échoué. Arrête-toi.

### 111. Créer le Worker

Dans Cloudflare, **Workers & Pages > Create**, choisis le Worker de départ, nomme-le `gamenight-bascule` et clique sur **Deploy**.

**Tu dois voir :** le Worker dans la liste.

**Si ça échoue :** le menu a changé de nom : décris à Claude ce que tu vois.

### 112. Afficher le code à coller

```sh
cat /opt/gn/depot/deploy/cloudflare/bascule.js
```

**Tu dois voir :** le code, qui commence par `// Bascule automatique`. Copie-le en entier.

**Si ça échoue :** `No such file` : mets le code à jour (étape 4).

### 113. Coller le code

Dans le Worker, **Edit code** : remplace tout par le code copié, puis **Deploy**.

**Tu dois voir :** le déploiement réussi, sans erreur rouge.

**Si ça échoue :** une erreur s'affiche : copie-la à Claude, n'ajoute aucune route.

### 114. Donner l'adresse de secours

Dans le Worker, **Settings > Variables**, ajoute `SECOURS_URL` avec l'adresse `https://….vercel.app`, puis `HEALTH_CHECK_SECRET` en type **Secret**, avec la même valeur que sur Vercel.

**Tu dois voir :** les deux variables dans la liste.

**Si ça échoue :** tu ne connais pas l'adresse : elle est dans Vercel, onglet **Domains**.

### 115. Allumer la bascule

Au même endroit, ajoute `BASCULE_ENABLED` = `true`, puis enregistre.

**Tu dois voir :** les trois variables dans la liste.

**Si ça échoue :** la valeur doit être exactement `true`, en minuscules.

### 116. Brancher le Worker sur le domaine

Dans le Worker, **Settings > Domains & Routes**, ajoute la route `TON_DOMAINE/*` et choisis **Fail open**.

**Tu dois voir :** la route dans la liste.

**Si ça échoue :** le site ne répond plus : supprime la route, il revient comme avant.

### 117. Vérifier que rien n'a changé

```sh
curl -sI https://TON_DOMAINE/
```

**Tu dois voir :** `HTTP/2 200`, sans ligne `x-gn-secours`.

**Si ça échoue :** une ligne `x-gn-secours` : le serveur maison n'est pas joint. Supprime la route et préviens Claude.

### 118. Simuler une panne

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml stop app
```

**Tu dois voir :** `Stopped`.

**Si ça échoue :** le conteneur ne s'arrête pas : attends une minute et relance.

### 119. Vérifier le secours

```sh
curl -sI https://TON_DOMAINE/
```

**Tu dois voir :** `x-gn-secours: vercel`.

**Si ça échoue :** une erreur `502` ou `530` sans cette ligne : vérifie les variables et la route, puis redémarre l'application (étape suivante).

### 120. Vérifier que la surveillance voit la panne

```sh
curl -s -o /dev/null -w '%{http_code}\n' https://TON_DOMAINE/api/health
```

**Tu dois voir :** `502`, `503` ou `530` : surtout pas `200`.

**Si ça échoue :** `200` : supprime la route et préviens Claude.

### 121. Rallumer le serveur

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d app
```

**Tu dois voir :** `Started`.

**Si ça échoue :** `error` : lis le journal (étape 32).

### 122. Vérifier le retour

```sh
curl -sI https://TON_DOMAINE/
```

**Tu dois voir :** après une minute, `HTTP/2 200` sans ligne `x-gn-secours`.

**Si ça échoue :** toujours `x-gn-secours` après 3 minutes : supprime la route (le site revient sur le serveur maison) et préviens Claude.
