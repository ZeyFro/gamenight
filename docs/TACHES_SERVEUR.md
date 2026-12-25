# Tâches planifiées sur le serveur maison (H02)

Minuteurs systemd de la VM Debian. Ils appellent l'application sur `127.0.0.1:3000`. Horaires : [CRONS_SERVEUR_MAISON.md](CRONS_SERVEUR_MAISON.md), en heure de Paris.

| Fichier | Rôle |
|---|---|
| `deploy/taches/appeler.sh <tâche>` | un appel ; lit `/opt/gn/app.env`, installé dans `/usr/local/lib/gamenight/` |
| `deploy/taches/gamenight-tache@.service` | exécution d'une tâche (`oneshot`) |
| `deploy/taches/minuteurs/*.timer` | 23 horaires |
| `deploy/taches/minuteurs.sh installer\|retirer\|etat` | mise en place et retrait |

Le dépôt doit être joignable à `/opt/gn/depot` (lien symbolique possible).

## Réglages lus dans `app.env`

| Variable | Effet |
|---|---|
| `TACHES_SERVEUR_ENABLED=true` | sans elle, chaque tâche s'arrête sans rien appeler |
| `READ_ONLY_MODE=true` | rien n'est appelé |
| `GAMENIGHT_RUNTIME_MODE` | doit valoir `primary`, sinon rien n'est appelé |
| `CRON_SECRET` | passé à curl par son entrée standard : ni argument, ni journal, ni fichier en plus |

Les interrupteurs de l'application restent seuls maîtres de ce que fait chaque route : éteinte, elle répond `{"enabled":false}`.

## Comportement
- **Double exécution** : systemd ne relance pas une tâche en cours. Pour les routes en 202, le travail continue après la réponse ; chaque budget interne (240 s au plus) reste inférieur à l'intervalle.
- **Journal** : `journalctl -u 'gamenight-tache@*'`. Un échec laisse l'unité en `failed` (vue par la sonde).
- **Redémarrage** : les minuteurs repartent au démarrage. Les tâches quotidiennes et hebdomadaires manquées sont rejouées une fois (`Persistent=true`) ; les tâches fréquentes attendent le créneau suivant, sans rafale.
- **Application pas encore prête** : après un redémarrage, le port de Docker répond avant Next. Le lanceur attend que la page d'accueil réponde (sans secret, 5 minutes au plus), puis appelle la tâche **une seule fois**. Aucun appel n'est rejoué.
- **Droits** : chaque tâche tourne sous un utilisateur jetable (`DynamicUser`) ; systemd lui donne une copie en lecture de `app.env` (`LoadCredential`). Le script exécuté est la copie de `/usr/local/lib/gamenight/` : après une mise à jour du dépôt qui le change, relancer `minuteurs.sh installer`.
- Non planifiées : `igdb-coop`, `seed-reconcile` et `tournament-badges` (manuelles). `faction-war` (1 h 35) et `rank-roles-sync` (5 h 50), une fois par jour, ne sont pas dans `CRONS_SERVEUR_MAISON.md` : leurs routes viennent de #1047 et #1041, à fusionner **avant** d'installer les minuteurs (sinon 404, unité en échec). `hosting-usage` est installée mais pas démarrée.

## Avant d'installer : un seul planificateur
Arrêter les tâches sur cron-job.org, et mettre la variable GitHub Actions `TOWER_TEAM_DAILY_ENABLED` à `false` (sinon le défi de 18 h a deux déclencheurs ; sa clé de jour empêche le doublon).

## Essai sous systemd (24/12/2026)
Conteneur Debian 13 jetable avec systemd 257 et une fausse application : installation, utilisateur jetable (copie de `app.env` lisible et non modifiable, original illisible), tâche quotidienne manquée rattrapée pendant que les connexions sont fermées (un seul appel après attente), retrait. Il a fallu y rendre les montages partagés (`mount --make-rshared /`), ce qu'une vraie machine fait déjà. Jamais essayé sur la VM du serveur.

## Écarts relevés (CRONS_SERVEUR_MAISON.md, CRONS.md, routes)
- Routes : 19 `cron` et 4 `backfill` dans cette branche (21 des 23 minuteurs ont leur route ici) ; 21 `cron` et 5 `backfill` une fois #1041, #1043 et #1047 fusionnées. Méthodes conformes (vérifié par `deploy-taches.test.ts`).
- `CRONS_SERVEUR_MAISON.md` parle d'un « Verrou » sur les backfills : il n'y en a aucun dans les routes (déjà noté dans l'audit, § 8).
- Il demande un verrou couvrant le travail des routes en 202 : non ajouté (il faudrait modifier l'application). Les budgets internes suffisent aux cadences choisies.
- Cadences différentes du tableau de `ALLUMAGES.md` (retenues ici : celles de `CRONS_SERVEUR_MAISON.md`) : `steam-library-full-sync` 6 h au lieu de 2 h ; `discord-thread-cleanup` 30 min au lieu de 15 ; `community-guild-sync` 1 h au lieu de 15 min ; décalage de quelques minutes sur les tâches quotidiennes.
- `booster-sync` : 30 min ici, l'audit (§ 4.2) proposait 1 h.
- `/api/health` figure parmi les tâches d'`ALLUMAGES.md` : ce n'est pas une tâche, elle revient à la sonde et à un moniteur extérieur.
- `steam-library-sync` : pause de 2 h à 8 h reprise telle quelle, toujours à confirmer par Maxime.
- `CRONS.md` ne fixe aucune cadence, hormis les conseils pour `tower-steam-autovalidate` (10 min) et `steam-library-sync` (environ 15 min) : conformes.

## Retour arrière
`sudo bash /opt/gn/depot/deploy/taches/minuteurs.sh retirer`, puis réactiver les tâches cron-job.org, **uniquement** vers la base qui fait foi.
