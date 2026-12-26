# Guide du jour J : GameNight sur le serveur maison

Pour Maxime, avec Claude à côté. **Une commande à la fois.** Si tu ne vois pas ce qui est annoncé, arrête-toi et colle le message à Claude (sans mot de passe ni jeton).

Sauf mention contraire, les commandes se tapent dans un terminal de la VM Debian (par Tailscale). Ne fais jamais de capture d'écran d'un fichier de `/opt/gn`.

## Ce qu'il faut savoir avant
- **Ne crée pas `/opt/gn/GO`.** L'ancien démarrage automatique lancerait une deuxième application. Ce guide utilise `deploy/compose.yaml`.
- Jamais deux bases qui écrivent : Vercel passe en lecture seule **avant** la copie finale, et y reste.
- Neon n'est pas mis à jour après la bascule : le secours Vercel montre les données du jour J.
- La VM : **8 Go de RAM au moins** pour construire l'application (elle en a 18). La construction fixe elle-même la mémoire de Node à 4 Go.
- Le cache de construction Docker grossit à chaque mise à jour : il a atteint 86 Go, rempli le disque et fait échouer la sauvegarde. L'étape 79 le limite à 10 Go.
- Les parties 1 et 2 ne touchent pas à la production. La partie 3 se fait après le « GO » écrit de la session principale.
- Tant que Neon bloque la base (quota dépassé, jusqu'au 1er janvier), la copie des parties 2 et 3 ne peut pas lire la source. La partie 1 peut se faire avant.
- Prérequis : les PR du mode lecture seule et des lots 16 à 18 sont dans `main`, et Vercel a déployé la lecture seule.

## Partie 1 : préparer (quelques jours avant)

### 1. Vérifier Docker

```sh
sudo docker compose version
```

**Tu dois voir :** `Docker Compose version` suivi de `v2.24` ou plus (ou `v5…`).

### 2. Trouver la copie du code sur le serveur

```sh
sudo find /opt /srv /home /root -name gamenight-server.mjs -not -path '*/node_modules/*'
```

**Tu dois voir :** une ou plusieurs lignes qui finissent par `/scripts/gamenight-server.mjs`. Une seule : prends-la. Plusieurs : prends celle qui commence par `/opt/gn/`. Aucune, ou plusieurs lignes et pas exactement une sous `/opt/gn/` : arrête-toi et colle-les à Claude. Ce qui précède `/scripts/` dans la ligne choisie est le **dossier du code**.

### 3. Donner à ce dossier un nom fixe

```sh
sudo ln -sn DOSSIER_DU_CODE /opt/gn/depot
```

**Tu dois voir :** rien. Remplace `DOSSIER_DU_CODE` par le dossier trouvé. Saute cette étape si c'est déjà `/opt/gn/depot`.

### 4. Mettre le code à jour

```sh
sudo git -C /opt/gn/depot pull --ff-only
```

**Tu dois voir :** `Already up to date.` ou une liste de fichiers, sans `error` ni `fatal`.

### 5. Vérifier que les outils sont là

```sh
ls /opt/gn/depot/deploy
```

**Tu dois voir :** `app-env.modele compose.yaml copie-base.sh essai-charge.mjs essai-restauration.sh lib-base.sh sauvegarde sauvegarde.sh sonde taches`.

### 6. Vérifier qu'aucune application ne tourne

```sh
sudo docker ps --format '{{.Names}} {{.Ports}}'
```

**Tu dois voir :** aucune ligne avec le port `3000`. Sinon, arrête-toi.

### 7. Vérifier l'absence du fichier GO

```sh
sudo ls /opt/gn
```

**Tu dois voir :** `depot`, peut-être `app.env`, mais **pas** `GO`.

### 8. Installer curl

```sh
sudo apt-get install -y curl
```

**Tu dois voir :** `curl is already the newest version` ou une installation sans erreur.

### 9. Créer le dossier des sauvegardes

```sh
sudo install -d -m 700 /opt/gn/sauvegardes
```

**Tu dois voir :** rien.

### 10. Vérifier qu'aucune ancienne base n'existe

**Le serveur utilise PostgreSQL 18, comme Neon.** Il n'y a rien à installer à la main : `deploy/compose.yaml` télécharge cette version, avec les outils de copie de la même version.

```sh
sudo docker volume ls -q --filter name=gamenight_donnees
```

**Tu dois voir :** rien. Une ligne `gamenight_donnees` veut dire qu'une base a déjà été créée (peut-être dans une autre version) : arrête-toi et envoie-la à Claude. Ne supprime jamais ce volume toi-même : c'est là que vit la base.

### 11. Créer le mot de passe de la base locale

```sh
sudo sh -c 'set -C; umask 077; printf "POSTGRES_PASSWORD=%s\n" "$(openssl rand -hex 24)" > /opt/gn/base.env'
```

**Tu dois voir :** rien. `cannot create /opt/gn/base.env: File exists` : il existe déjà, rien n'est écrasé. Garde-le.

### 12. Créer le fichier de réglages de l'application

```sh
sudo sh -c 'set -C; umask 077; cat /opt/gn/depot/deploy/app-env.modele > /opt/gn/app.env'
```

**Tu dois voir :** rien. `cannot create … File exists` : il existe déjà, rien n'est écrasé. Garde-le et demande à Claude de le comparer au modèle avant l'étape 14.

### 13. Lire le mot de passe de la base

```sh
sudo cat /opt/gn/base.env
```

**Tu dois voir :** `POSTGRES_PASSWORD=` suivi de 48 caractères. Il sert à l'étape suivante, nulle part ailleurs.

### 14. Remplir les réglages

Suis les commentaires du fichier (retire le `#` des lignes utilisées). Pour les essais : `GAMENIGHT_RUNTIME_MODE=isolated`, `TACHES_SERVEUR_ENABLED=false`, **sans** `BLOB_READ_WRITE_TOKEN` ni `SESSION_MEDIA_BLOB_TOKEN` (ils permettent de supprimer de vraies images). `AUTH_URL` est ta future adresse en `https`.

Une valeur masquée par Vercel se reprend chez son fournisseur (portail Discord, Steam…). Si `AUTH_SECRET` est illisible, un nouveau déconnectera tout le monde ; si les clés `WEB_PUSH_VAPID_*` le sont, les notifications seront à réactiver. Demande à Claude avant de décider.

```sh
sudo nano /opt/gn/app.env
```

**Tu dois voir :** l'éditeur. Pour enregistrer : `Ctrl+O`, `Entrée`, puis `Ctrl+X`.

### 15. Relire les noms remplis, sans les valeurs

```sh
sudo grep -oE '^[A-Z0-9_]+=' /opt/gn/app.env
```

**Tu dois voir :** au moins `DATABASE_URL=`, `DATABASE_DRIVER=`, `AUTH_URL=`, `AUTH_SECRET=`, `GAMENIGHT_RUNTIME_MODE=`, `GAMENIGHT_MIGRATION_GATE=`, `CRON_SECRET=`, `HEALTH_CHECK_SECRET=` et les `DISCORD_…`.

### 16. Construire l'application

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml build app
```

**Tu dois voir :** après plusieurs minutes, `Built`, sans `ERROR`. `heap out of memory` ou `no space left on device` : arrête-toi et envoie le message à Claude.

### 17. Démarrer la base

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d db
```

**Tu dois voir :** `Container gamenight-db-1 Started`. La base est dans le volume `gamenight_donnees` : recréer le conteneur la garde, `down -v` l'efface.

### 18. Créer le fichier des alertes Telegram

```sh
sudo sh -c 'set -C; umask 077; cat /opt/gn/depot/deploy/sonde/sonde-env.modele > /opt/gn/sonde.env'
```

**Tu dois voir :** rien. `cannot create … File exists` : il existe déjà, garde-le.

### 19. Remplir les alertes Telegram

```sh
sudo nano /opt/gn/sonde.env
```

**Tu dois voir :** l'éditeur. Remplis le jeton du robot et le numéro de conversation.

### 20. Essayer l'alerte

```sh
sudo bash /opt/gn/depot/deploy/sonde/sonde.sh essai
```

**Tu dois voir :** `Message envoyé.` et le message sur ton téléphone.

### 21. Préparer le tunnel Cloudflare

Dans Cloudflare, **Zero Trust > Networks > Tunnels** : crée un tunnel, copie son jeton, et ajoute un nom public (ton domaine) vers le service `http://app:3000`. Puis, dans **Security > WAF**, une règle qui **bloque** les chemins commençant par `/api/cron` ou `/api/backfill`.

**Tu dois voir :** le tunnel créé, marqué inactif.

### 22. Créer le fichier du tunnel

```sh
sudo sh -c 'set -C; umask 077; : > /opt/gn/tunnel.env'
```

**Tu dois voir :** rien. `cannot create … File exists` : il existe déjà, garde-le.

### 23. Y coller le jeton

```sh
sudo nano /opt/gn/tunnel.env
```

**Tu dois voir :** l'éditeur. Une seule ligne : `TUNNEL_TOKEN=` suivi du jeton.

## Partie 2 : répétition (sans toucher à la production)

### 24. Créer le fichier de la source

```sh
sudo sh -c 'set -C; umask 077; : > /opt/gn/copie.env'
```

**Tu dois voir :** rien. `cannot create … File exists` : il existe déjà, garde-le.

### 25. Y mettre l'adresse de Neon

Dans Neon, **Connect**, décoche **Connection pooling** (l'adresse ne doit pas contenir `-pooler`), et colle l'adresse entre apostrophes.

```sh
sudo nano /opt/gn/copie.env
```

**Tu dois voir :** l'éditeur. Une ligne : `SOURCE_DATABASE_URL=` suivi de l'adresse.

### 26. Essai de copie (n'écrit rien)

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/copie-base.sh
```

**Tu dois voir :** `Source : … lecture seule` avec un nombre de tables et de lignes, puis `ESSAI : rien n'a été écrit`.

### 27. Copie d'essai

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/copie-base.sh --executer --confirmation="ECRIRE DANS gamenight"
```

**Tu dois voir :** `CONTRÔLES OK`. Un message `REFUS` n'a rien écrit : envoie-le à Claude. Pour refaire la répétition, arrête l'application, puis ajoute `--remplacer` et la phrase que le script indique. Si `la source a changé` : quelqu'un utilisait le site, c'est normal à ce stade, continue. Si `la cible diffère` : arrête-toi.

### 28. Prouver que la sauvegarde se restaure

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/essai-restauration.sh --executer --confirmation="TESTER LA RESTAURATION"
```

**Tu dois voir :** `RESTAURATION OK`.

### 29. Démarrer l'application en essai

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d app
```

**Tu dois voir :** `Container gamenight-app-1 Started`.

### 30. Lire son journal

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml logs --tail 20 app
```

**Tu dois voir :** `[migration-gate] Schéma à jour`, sans `failed to start`.

### 31. Ouvrir la page d'accueil

```sh
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/
```

**Tu dois voir :** `200`.

### 32. Mesurer la charge

```sh
sudo sh -c 'docker exec -i gamenight-app-1 node --input-type=module - --paralleles=20 < /opt/gn/depot/deploy/essai-charge.mjs'
```

**Tu dois voir :** un tableau, des statuts `200`, une ligne `total`. Envoie-le à Claude.

### 33. Arrêter l'application d'essai

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml stop app
```

**Tu dois voir :** `Container gamenight-app-1 Stopped`.

## Partie 3 : le jour J

Préviens le groupe : le site sera en pause. Ne commence qu'avec le « GO » écrit.

### 34. Mettre Vercel en lecture seule

Dans Vercel, **Settings > Environment Variables**, ajoute `READ_ONLY_MODE` = `true` (Production), puis **redéploie**. Attends ensuite 5 minutes.

**Tu dois voir :** sur le site actuel, le bandeau « GameNight est en pause, retour bientôt. »

### 35. Couper les anciens planificateurs

Sur cron-job.org, désactive toutes les tâches GameNight. Sur GitHub, **Settings > Secrets and variables > Actions > Variables**, mets `TOWER_TEAM_DAILY_ENABLED` à `false`.

**Tu dois voir :** toutes les tâches GameNight désactivées.

### 36. Copie finale

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/copie-base.sh --executer --remplacer --confirmation="EFFACER ET ECRIRE DANS gamenight"
```

**Tu dois voir :** `Ancienne base du serveur enregistrée avant effacement`, puis `CONTRÔLES OK`. Tout `ÉCHEC` ou `REFUS` : arrête-toi et fais le retour arrière A.

Le script refuse d'effacer la base tant que l'application tourne, même sans aucun visiteur (`l'application tourne` : refais l'étape 33, puis relance), ou tant qu'une connexion est ouverte sur la base. Il ne sait pas que la bascule a eu lieu : application arrêtée après l'étape 39, il accepterait. La vraie protection reste l'étape 38.

**Ne relance jamais cette copie après l'étape 39** : elle remplacerait ce que les membres ont écrit par l'ancienne base de Neon.

### 37. Sauvegarder et vérifier la copie finale

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/essai-restauration.sh --executer --confirmation="TESTER LA RESTAURATION"
```

**Tu dois voir :** `RESTAURATION OK … Identique à la base du serveur.`

### 38. Effacer l'adresse de Neon du serveur

```sh
sudo rm /opt/gn/copie.env
```

**Tu dois voir :** rien. La copie finale ne peut plus être relancée.

### 39. Passer en mode principal

Mets `GAMENIGHT_RUNTIME_MODE=primary` et `TACHES_SERVEUR_ENABLED=true`, ajoute les deux jetons d'images (`BLOB_READ_WRITE_TOKEN`, `SESSION_MEDIA_BLOB_TOKEN`). `READ_ONLY_MODE` ne doit **pas** être à `true` ici.

```sh
sudo nano /opt/gn/app.env
```

**Tu dois voir :** l'éditeur.

### 40. Démarrer l'application

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d app
```

**Tu dois voir :** `Container gamenight-app-1 Started`.

### 41. Contrôler la santé (application et base)

```sh
sudo bash /opt/gn/depot/deploy/sonde/sonde.sh
```

**Tu dois voir :** `sonde : tout va bien`. Attends 30 secondes et relance si l'application démarre encore.

### 42. Ouvrir le tunnel

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d tunnel
```

**Tu dois voir :** `Container gamenight-tunnel-1 Started`.

### 43. Vérifier le tunnel

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml logs --tail 20 tunnel
```

**Tu dois voir :** `Registered tunnel connection`.

### 44. Vérifier que les tâches sont fermées à l'extérieur

```sh
curl -s -o /dev/null -w '%{http_code}\n' https://TON_DOMAINE/api/cron/reminders
```

**Tu dois voir :** `403` (règle Cloudflare). Remplace `TON_DOMAINE`. Un `401` : la règle manque.

### 45. Ajouter l'adresse de connexion Discord

Portail développeur Discord, **OAuth2 > Redirects** : **ajoute** `https://TON_DOMAINE/api/auth/callback/discord` (garde l'ancienne). Pour le retour arrière, note deux adresses actuelles : **Interactions Endpoint URL** (page **General Information**) et **Endpoint URL** (page **Webhooks**, si elle est remplie).

**Tu dois voir :** l'adresse enregistrée.

### 46. Te connecter depuis ton téléphone (en 4G)

Ouvre `https://TON_DOMAINE` et connecte-toi avec Discord. **Si ça ne marche pas, fais le retour arrière A** avant d'aller plus loin.

**Tu dois voir :** tes soirées, ta bibliothèque et ton profil, comme avant.

### 47. Envoyer les commandes Discord vers le serveur

**General Information > Interactions Endpoint URL** : `https://TON_DOMAINE/api/discord/interactions`. Si **Webhooks > Endpoint URL** est rempli : `https://TON_DOMAINE/api/discord/webhook-events`.

**Tu dois voir :** Discord accepte l'enregistrement, et `/aide` répond.

> **Point de non-retour.** Dès que les membres utilisent le serveur, ce qu'ils écrivent n'existe que sur lui.

### 48. Installer les tâches planifiées

```sh
sudo bash /opt/gn/depot/deploy/taches/minuteurs.sh installer
```

**Tu dois voir :** `Minuteurs installés.`

### 49. Voir les horaires

```sh
sudo bash /opt/gn/depot/deploy/taches/minuteurs.sh etat
```

**Tu dois voir :** des lignes `gamenight-tache@…timer` avec une prochaine heure.

### 50. Lancer une tâche à la main

```sh
sudo systemctl start gamenight-tache@reminders.service
```

**Tu dois voir :** rien.

### 51. Lire son résultat

```sh
sudo journalctl -u gamenight-tache@reminders.service -n 5 --no-pager
```

**Tu dois voir :** `reminders : 200 en … s`.

### 52. Créer l'utilisateur de la sonde

```sh
sudo useradd --system --no-create-home --shell /usr/sbin/nologin gamenight-sonde
```

**Tu dois voir :** rien. `already exists` : continue.

### 53. Copier la sonde hors du dépôt

```sh
sudo install -D -m 755 /opt/gn/depot/deploy/sonde/sonde.sh /usr/local/lib/gamenight/sonde.sh
```

**Tu dois voir :** rien.

### 54. Installer le service de la sonde

```sh
sudo install -m 644 /opt/gn/depot/deploy/sonde/gamenight-sonde.service /etc/systemd/system/
```

**Tu dois voir :** rien.

### 55. Installer son horaire

```sh
sudo install -m 644 /opt/gn/depot/deploy/sonde/gamenight-sonde.timer /etc/systemd/system/
```

**Tu dois voir :** rien.

### 56. Recharger systemd

```sh
sudo systemctl daemon-reload
```

**Tu dois voir :** rien.

### 57. Activer la sonde

```sh
sudo systemctl enable --now gamenight-sonde.timer
```

**Tu dois voir :** `Created symlink …`.

### 58. Installer la sauvegarde de la base

Chaque nuit à 4 h 20, la base du serveur est sauvegardée dans `/opt/gn/sauvegardes`. Ces fichiers contiennent des **données personnelles** : après **30 jours**, tout fichier `.dump` de ce dossier est effacé, sauf si les sauvegardes échouent (dans ce cas rien n'est effacé).

```sh
sudo install -m 644 /opt/gn/depot/deploy/sauvegarde/gamenight-sauvegarde.service /opt/gn/depot/deploy/sauvegarde/gamenight-sauvegarde.timer /etc/systemd/system/
```

**Tu dois voir :** rien.

### 59. Recharger systemd

```sh
sudo systemctl daemon-reload
```

**Tu dois voir :** rien.

### 60. Faire une première sauvegarde

```sh
sudo systemctl start gamenight-sauvegarde.service
```

**Tu dois voir :** rien. Un message `failed` : lis le résultat avec l'étape suivante et envoie-le à Claude.

### 61. Lire son résultat

```sh
sudo journalctl -u gamenight-sauvegarde.service -n 8 --no-pager
```

**Tu dois voir :** `Sauvegarde OK : /sauvegardes/auto-…`.

### 62. Activer la sauvegarde de chaque nuit

```sh
sudo systemctl enable --now gamenight-sauvegarde.timer
```

**Tu dois voir :** `Created symlink …`.

### 63. Ajouter le moniteur extérieur

Dans un service de surveillance extérieur, ajoute `https://TON_DOMAINE/api/health` avec l'en-tête `Authorization: Bearer` suivi de ton `HEALTH_CHECK_SECRET`. Lui seul préviendra si le serveur est éteint.

**Tu dois voir :** le moniteur au vert.
Laisse `READ_ONLY_MODE=true` sur Vercel : c'est le secours en lecture seule.

## Vérifications du lendemain

### 64. Tâches en échec

```sh
systemctl list-units --state=failed 'gamenight-tache@*'
```

**Tu dois voir :** `0 loaded units listed`.

### 65. Place sur le disque

```sh
df -h /
```

**Tu dois voir :** `Use%` sous `85%`.

## Retour arrière

### A. Avant que les membres n'utilisent le serveur (rien n'est perdu)

### 66. Retirer les tâches

```sh
sudo bash /opt/gn/depot/deploy/taches/minuteurs.sh retirer
```

**Tu dois voir :** `Minuteurs retirés.`

### 67. Arrêter le tunnel et l'application

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml stop tunnel app
```

**Tu dois voir :** les deux conteneurs `Stopped`. La base reste en place.

### 68. Réouvrir Vercel

Dans Vercel, supprime `READ_ONLY_MODE`, redéploie et attends la fin du déploiement. Discord refuse l'adresse de Vercel tant qu'il est en pause.

**Tu dois voir :** le site sans bandeau.

### 69. Remettre Discord comme avant

Dans le portail Discord, remets les deux adresses notées (Vercel).

**Tu dois voir :** les anciennes adresses enregistrées. Pour recommencer un autre jour, reprends aux étapes 24 et 25 (l'adresse de Neon a été effacée).

### 70. Relancer les anciens planificateurs

Réactive les tâches cron-job.org et remets `TOWER_TEAM_DAILY_ENABLED` à `true`.

**Tu dois voir :** les tâches actives.

### 71. Remettre le serveur en mode essai

```sh
sudo nano /opt/gn/app.env
```

**Tu dois voir :** l'éditeur. Remets `GAMENIGHT_RUNTIME_MODE=isolated` et `TACHES_SERVEUR_ENABLED=false`, et retire les deux jetons d'images.

### 72. Couper la sonde, si tu l'avais activée

```sh
sudo systemctl disable --now gamenight-sonde.timer
```

**Tu dois voir :** `Removed …` ; un message `does not exist` veut dire qu'il n'y avait rien à couper.

### 73. Couper la sauvegarde, si tu l'avais activée

```sh
sudo systemctl disable --now gamenight-sauvegarde.timer
```

**Tu dois voir :** `Removed …` ; un message `does not exist` veut dire qu'il n'y avait rien à couper.

### B. Après utilisation du serveur

Revenir à Vercel ferait perdre tout ce qui a été écrit depuis la bascule, et aucun script ne recopie vers Neon. **Ne le fais pas seul.** Fige la situation avec les trois étapes ci-dessous, puis appelle la session principale.

### 74. Ouvrir les réglages

```sh
sudo nano /opt/gn/app.env
```

**Tu dois voir :** l'éditeur. Ajoute la ligne `READ_ONLY_MODE=true`.

### 75. Appliquer la pause

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d app
```

**Tu dois voir :** `Started`, puis le bandeau de pause sur le site.

### 76. Sauvegarder la base du serveur

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/essai-restauration.sh --executer --confirmation="TESTER LA RESTAURATION"
```

**Tu dois voir :** `Sauvegarde : /sauvegardes/…` puis `RESTAURATION OK`. Note le nom du fichier : il est dans `/opt/gn/sauvegardes`.

## Plus tard : installer une nouvelle version

GitHub ne met à jour que Neon : la base du serveur se met à jour ici, dans cet ordre.

### 77. Récupérer le code

```sh
sudo git -C /opt/gn/depot pull --ff-only
```

**Tu dois voir :** la liste des fichiers changés.

### 78. Construire

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml build app
```

**Tu dois voir :** `Built`.

### 79. Limiter le cache de construction

```sh
sudo docker builder prune -af --max-used-space 10GB
```

**Tu dois voir :** une ligne `Total:` avec la place libérée (`0B` s'il n'y avait rien à retirer). `unknown flag` : envoie le message à Claude. La mise à jour automatique du serveur (`/opt/gn/maj.sh`, hors du dépôt) limite aussi ce cache à 10 Go. La base et ses sauvegardes ne sont pas touchées.

### 80. Sauvegarder avant de toucher à la base

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/essai-restauration.sh --executer --confirmation="TESTER LA RESTAURATION"
```

**Tu dois voir :** `RESTAURATION OK`.

### 81. Appliquer les migrations

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm app npx prisma migrate deploy
```

**Tu dois voir :** `All migrations have been successfully applied.` ou `No pending migrations to apply.` (des lignes `npm notice` peuvent suivre).

### 82. Redémarrer

```sh
sudo docker compose -f /opt/gn/depot/deploy/compose.yaml up -d app
```

**Tu dois voir :** `Started` (ou `Running` si rien n'a changé).

### 83. Réinstaller les tâches planifiées

```sh
sudo bash /opt/gn/depot/deploy/taches/minuteurs.sh installer
```

**Tu dois voir :** `Minuteurs installés.`

### 84. Réinstaller la sonde

```sh
sudo install -m 755 /opt/gn/depot/deploy/sonde/sonde.sh /usr/local/lib/gamenight/sonde.sh
```

**Tu dois voir :** rien.

### 85. Réinstaller la sauvegarde

```sh
sudo install -m 644 /opt/gn/depot/deploy/sauvegarde/gamenight-sauvegarde.service /opt/gn/depot/deploy/sauvegarde/gamenight-sauvegarde.timer /etc/systemd/system/
```

**Tu dois voir :** rien.

### 86. Recharger systemd

```sh
sudo systemctl daemon-reload
```

**Tu dois voir :** rien.
