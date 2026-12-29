# Recette : test de restauration et test de panne complète (serveur maison)

**Statut : procédure écrite, jamais exécutée.** Aucun test n'a été lancé pour rédiger ce document. Les commandes sont celles du dépôt ([GUIDE_JOUR_J.md](GUIDE_JOUR_J.md), [SERVEUR_MAISON_OUTILS.md](SERVEUR_MAISON_OUTILS.md), [BASCULE_CLOUDFLARE.md](BASCULE_CLOUDFLARE.md)) et des scripts `deploy/`. Elles ne s'exécutent pas aujourd'hui : la bascule n'est pas posée sur Cloudflare, la réplication vers Neon n'est pas faite, et le serveur n'est pas en service.

**Pourquoi cette recette.** Deux points du cahier sont ouverts parce que jamais éprouvés : « Sauvegarde de la machine virtuelle chaque nuit (3 gardées), copie vers un PC hors du serveur. **Restauration jamais testée** » ([HEBERGEMENT_SERVEUR_MAISON.md](HEBERGEMENT_SERVEUR_MAISON.md)) et la bascule automatique, « codée et essayée en local, jamais posée sur Cloudflare ». Une sauvegarde non restaurée n'est pas une sauvegarde.

## Règles communes

1. **Rien de destructeur sans phrase de confirmation exacte** : les scripts refusent d'écrire sans `--executer` et la phrase attendue. Ne jamais la taper par habitude : chaque écriture est nommée dans la procédure.
2. **Aucun secret** dans une sortie conservée, une capture ou un message : pas de `POSTGRES_PASSWORD`, pas de chaîne de connexion, pas de `TUNNEL_TOKEN`, pas de jeton de bot.
3. **La base Neon n'est jamais touchée** par cette recette. Seuls comptent la base du serveur (`db`, en local dans les conteneurs) et les fichiers de `/opt/gn/sauvegardes`.
4. **Aucune notification Discord réelle** n'est provoquée : les essais se font avec un compte de test et, si un parcours Discord est vérifié, le message ne part pas vers un tiers.
5. **Lecture seule par défaut** : toute commande de cette recette lancée sans `--executer` est un essai qui n'écrit rien. C'est l'état à privilégier pour une première passe.
6. **Hors heures de soirée** : les parties A3 et B coupent le service. Prévenir les membres, choisir un créneau creux, et ne jamais faire coïncider avec une sauvegarde (4 h 20, heure de Paris) ni avec une migration.
7. **Consignation** : date et heure (Paris), compte utilisé, commande lancée, sortie observée, résultat OK ou KO. Une sortie qui contient des données personnelles n'est pas recopiée : seuls les compteurs et le verdict le sont.
8. **Critère** : OK seulement si la sortie attendue est observée mot pour mot. Sinon KO : noter l'écart, ne rien corriger à la main, prévenir Maxime.

## Partie A — Test de restauration

Trois paliers, du moins risqué au plus risqué. Le palier A1 doit être vert avant de passer au suivant.

### A1. Restauration comparée dans une base jetable (aucun risque)

- **Ce qu'on prouve** : une sauvegarde fraîche se restaure à l'identique, avec ses migrations.
- **Où** : serveur, conteneur `outils` (PostgreSQL de la même version majeure que la base écrite).
- **Actions** :
  1. Essai, qui n'écrit rien :
     `sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/essai-restauration.sh`
     Attendu : la base du serveur décrite en une ligne, `ESSAI : rien n'a été écrit`, la mention de la base `gamenight_essai_restauration` recréée puis supprimée.
  2. Le test réel, dans la base jetable seulement :
     `sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/essai-restauration.sh --executer --confirmation="TESTER LA RESTAURATION"`
     Attendu : `RESTAURATION OK : …`, un nombre de migrations supérieur à zéro, et `Identique à la base du serveur` quand la comparaison est possible.
  3. Si la sortie signale que la base a changé pendant la sauvegarde, refaire l'essai à un moment creux : la comparaison exacte est alors impossible et la preuve est incomplète.
- **Ce qui est écrit** : uniquement `gamenight_essai_restauration`, supprimée à la sortie (piège `EXIT` du script). La base du serveur est lue, jamais modifiée.
- **Critère OK** : `RESTAURATION OK` et au moins une migration. KO si `ÉCHEC : la restauration diffère de la base`, `aucune migration`, ou un refus.
- **Retour arrière** : sans objet. Si un arrêt brutal laisse la base d'essai, la supprimer par `drop database if exists gamenight_essai_restauration with (force)` depuis le conteneur `outils`, jamais depuis l'application.
- **Fréquence proposée** : une fois par mois, et après tout changement de version majeure de PostgreSQL.

### A2. Restauration d'une sauvegarde déjà ancienne (rotation)

- **Ce qu'on prouve** : les fichiers conservés (30 jours par défaut, `GN_CONSERVATION_JOURS`) restent restaurables, pas seulement celui de la nuit.
- **Actions** :
  1. Lister les sauvegardes : `sudo docker compose -f /opt/gn/depot/deploy/compose.yaml run --rm outils /outils/restaurer.sh`
     Attendu : une liste datée, la plus récente en dernier.
  2. Relever un fichier de plus de sept jours (chemin commençant par `/sauvegardes/`).
  3. Rejouer A1 avec ce fichier : `… /outils/essai-restauration.sh --fichier=/sauvegardes/<fichier> --executer --confirmation="TESTER LA RESTAURATION"`
     Attendu : `RESTAURATION OK` et les migrations contenues dans cette sauvegarde.
- **Critère OK** : l'essai réussit sur un fichier ancien. KO si `abîmée ou incomplète` : noter le fichier, ne pas l'effacer, prévenir Maxime.
- **Limite à écrire dans le compte rendu** : ceci ne prouve pas la sauvegarde de la machine virtuelle (Proxmox, 3 gardées) ni la copie vers le PC hors du serveur. Ces deux-là se vérifient par une restauration de la VM entière, hors périmètre de cette recette, décidée par Maxime.

### A3. Restauration réelle dans la base du serveur (fenêtre de maintenance)

- **Ce qu'on prouve** : le retour en service après une perte de données, avec le code à jour.
- **Prérequis** : A1 vert, une sauvegarde dont on connaît la date, l'accord écrit de Maxime, et l'heure notée dans le journal. Le site est **en panne pendant l'opération**.
- **Actions** (pas à pas d'origine : [GUIDE_JOUR_J.md](GUIDE_JOUR_J.md), étapes 95 à 101) :
  1. Arrêter l'application (`docker compose … stop app`). Attendu : `Stopped`.
  2. Vérifier que la base tourne (`… up -d db`). Attendu : `Started` ou `Running`.
  3. Lister les sauvegardes et noter le fichier choisi (`… /outils/restaurer.sh`).
  4. Essai sans écriture sur ce fichier (`… --fichier=FICHIER_CHOISI`). Attendu : `ESSAI : rien n'a été écrit` et la place libre nécessaire annoncée. Vérifier `df -h /` : la place libre doit être au moins égale.
  5. Restaurer : `… /outils/restaurer.sh --fichier=FICHIER_CHOISI --executer --confirmation="REMPLACER gamenight"`.
     Attendu : `BASE RESTAURÉE`, et le fichier `avant-restauration-…` qui garde la base d'avant.
  6. Mettre la base à la version du code : `… run --rm app npx prisma migrate deploy`. Attendu : aucune migration en échec.
  7. Redémarrer l'application et vérifier : page d'accueil, connexion avec le compte de test, une soirée existante lisible, `/api/health`.
- **Critère OK** : `BASE RESTAURÉE`, migrations appliquées sans échec, et les quatre vérifications de l'étape 7 observées à la date de la sauvegarde restaurée. KO au moindre refus, échec de migration, ou page en erreur après redémarrage.
- **Retour arrière** : remettre la base d'avant avec le fichier `avant-restauration-…` par la même commande de restauration (essai puis `--executer`). Ne jamais effacer ce fichier avant la fin de la vérification.
- **Images des membres** : elles sont hors de la base (archive `images-*.tar`, 7 jours). Après une restauration de base, si des images manquent, les remettre avec la commande de [SERVEUR_MAISON_OUTILS.md](SERVEUR_MAISON_OUTILS.md) § « Sauvegarde planifiée », et le consigner comme un point distinct.
- **Limite à écrire** : restaurer la base ne rejoue ni les messages Discord déjà envoyés ni les notifications en attente ; les créations faites après la sauvegarde sont perdues. C'est le prix d'une restauration, pas un défaut.

## Partie B — Test de panne complète

**Ce qu'on prouve** : le serveur devenant injoignable, le site et les commandes Discord ne tombent pas en erreur mais passent en secours en lecture seule, les écritures sont refusées, et le retour est automatique.

### B0. Prérequis à réunir avant le test

1. Le Worker de bascule est installé sur Cloudflare avec `BASCULE_ENABLED=true`, `SECOURS_URL` vers la production Vercel, le secret `HEALTH_CHECK_SECRET` et la route du domaine ([BASCULE_CLOUDFLARE.md](BASCULE_CLOUDFLARE.md)).
2. Vercel porte `READ_ONLY_MODE=true` **en permanence** et a été redéployé après ce réglage. Sans cela, la bascule n'envoie rien au secours.
3. Une copie de secours récente existe et date de moins de 48 h : `sudo bash /opt/gn/depot/deploy/copie-secours.sh --verifier`. Attendu : une copie datée, lisible, avec un verdict favorable.
4. Le même `AUTH_SECRET` est posé sur le serveur et sur Vercel, sinon les sessions tombent pendant la pause.
5. Un moniteur extérieur est actif : la sonde du serveur ne peut rien signaler quand le serveur lui-même est coupé.
6. L'URL des interactions Discord pointe bien sur le domaine servi par le Worker, sinon la commande échoue au lieu de répondre « en pause ».

Si un prérequis manque, **ne pas commencer** : le test mesurerait une panne réelle au lieu d'une bascule maîtrisée.

### B1. Trois pannes, de la plus douce à la plus complète

Les rejouer dans cet ordre, en revenant à l'état normal entre chacune.

| Niveau | Geste | Ce que ça simule |
|---|---|---|
| 1. Application arrêtée | arrêter le conteneur `app` | plantage ou redémarrage de l'application |
| 2. Tunnel coupé | arrêter `cloudflared` | perte d'internet ou de tunnel, serveur encore sain |
| 3. Serveur éteint | éteindre la machine virtuelle, puis le serveur | coupure de courant, panne matérielle |

Geste : celui du [GUIDE_JOUR_J.md](GUIDE_JOUR_J.md) pour ces services. Aucun `down -v`, jamais : cela efface les volumes, donc la base et les images.

### B2. Constats pendant la panne

Pour chaque niveau, faire les constats suivants depuis un poste extérieur (téléphone en 4G, par exemple), et les consigner :

1. **Page** : le site s'affiche avec le bandeau « GameNight est en pause, retour bientôt. » — pas une erreur Cloudflare, pas une page blanche.
2. **Écriture depuis le site** : une action est refusée, avec le message de pause. Aucune donnée ne doit être enregistrée.
3. **Commande Discord** : la réponse est privée et annonce la pause, elle n'échoue pas et n'est pas publique.
4. **`/api/health`** : ne passe jamais au secours, il doit signaler la panne (c'est ainsi que la surveillance la voit).
5. **Routes de tâches** (`/api/cron`, `/api/backfill`) : jamais servies par le secours.
6. **Session** : un membre déjà connecté le reste ; la connexion Discord est fermée pendant la pause.
7. **Après 36 à 48 h de panne** : le secours finit par afficher « en pause » faute de copie récente. Ce n'est pas un défaut, c'est la limite annoncée : ne pas laisser le test durer jusque-là.

### B3. Retour à la normale

1. Rallumer dans l'ordre inverse (serveur, machine virtuelle, tunnel, application).
2. Constater le retour **automatique** : le site répond de nouveau depuis le serveur, sans changer de variable ni redéployer.
3. Vérifier qu'une écriture repasse : une action de test sur le compte de test, puis son contrôle en base.
4. Vérifier qu'aucune écriture n'a été perdue ni dupliquée pendant la bascule : comparer le nombre de lignes de l'objet de test avant et après.
5. Consigner le délai de retour observé (le Worker cesse d'attendre le serveur pendant 20 s après des échecs ; c'est un ordre de grandeur, à relever, pas à supposer).

### Critères du test de panne

- **OK** si, aux trois niveaux : le secours s'affiche avec le bandeau, toute écriture est refusée, la commande Discord répond en privé « en pause », `/api/health` signale la panne, et le retour est automatique avec une écriture de nouveau possible.
- **KO** si une page renvoie une erreur brute, si une écriture passe pendant la panne, si une commande Discord échoue au lieu de répondre, si le secours reste affiché après le retour, ou si une donnée est perdue sans explication. Dans tous ces cas : arrêter le test, revenir à l'état normal, prévenir Maxime, ne pas enchaîner.

### Limites connues, à écrire dans le compte rendu

- Le secours montre la dernière copie, pas l'état de l'instant de la panne.
- Une commande Discord que le serveur traiterait en plus de 2 s est annoncée « en pause » alors qu'elle a pu être faite.
- Un redémarrage de l'application peut provoquer une très courte bascule.
- Une panne de plus de 48 h affiche « en pause » : le secours n'est pas un service de secours durable.
- La réplication vers Neon et la copie de secours n'ont jamais été essayées contre Neon : ce test les éprouve, il ne prouve pas les quotas ni l'historique de Neon.

## Partie C — Après le test

1. Consigner chaque palier (A1, A2, A3, B1 à B3) avec date, compte, sortie observée et verdict, sans secret.
2. Mettre à jour les lignes d'état concernées dans [ETAT.md](ETAT.md) : H01 (exploitation du serveur), H02 et H05 selon ce qui a été observé. Un test réussi sur un palier ne vaut pas pour les autres.
3. Ranger les captures datées au format `<Id>-AAAAMMJJ-HHMM.png`, pseudos d'autres membres masqués, et ne jamais y laisser apparaître une adresse de connexion ni un secret.
4. Garder les fichiers `avant-restauration-…` et `avant-remplacement-…` jusqu'à la fin de la vérification, puis laisser la rotation normale (30 jours) les effacer.

## Ce que cette recette ne prouve pas

- La restauration de la machine virtuelle entière depuis Proxmox, ni celle de la copie hors du serveur : décision et procédure distinctes.
- La copie Neon → PostgreSQL du jour de la bascule (H02) : autre opération, autre recette.
- La tenue en charge, la mémoire et les temps de réponse : voir l'essai de charge de [SERVEUR_MAISON_OUTILS.md](SERVEUR_MAISON_OUTILS.md).
- Un incident réel : une panne subie ne prévient pas, ne choisit pas son heure et peut cumuler deux causes.
