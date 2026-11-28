# Prompt : tout allumer et tout tester

Maxime copie le bloc ci-dessous dans ChatGPT (celui qui a accès à Vercel). Il suit [ALLUMAGES.md](ALLUMAGES.md), qui reste la référence (variables exactes, vérifications, retour arrière). Les résultats reviennent ensuite à Claude, qui met à jour [CAHIER_FINAL.md](CAHIER_FINAL.md) et [AVANCEMENT_20261128.md](AVANCEMENT_20261128.md).

**Avant de commencer (Maxime)** : Neon est plein, **10 branches sur 10**. ALLUMAGES.md exige une branche de sauvegarde avant les lots B, E, G et H : supprimer d'abord, dans la console Neon, les anciennes sauvegardes devenues inutiles (par exemple `avant-R2-20261125`, `avant-R3-20261125`, `avant-QA-20261124`, `avant-recette-20261124`). Sans place libre, la sauvegarde échoue et le lot doit attendre.

---

```text
Tu es ChatGPT et tu as accès au projet Vercel « gamenight » (Production : https://gamenight-zeyfro.vercel.app).
Objectif : allumer toutes les fonctions de GameNight, lot par lot, puis les faire tester par de vrais comptes,
pour que le cahier des charges puisse passer au vert. Référence obligatoire : docs/ALLUMAGES.md du dépôt
ZeyFro/gamenight (branche main). En cas de doute, ALLUMAGES.md a raison et tu t'arrêtes pour demander à Maxime.

RÈGLES (non négociables)
1. Vercel → Settings → Environment Variables → Production seulement. Jamais Preview ni Development.
2. Valeur exacte `true`, type Plain. Ne jamais afficher, copier ou écrire la valeur d'un secret (dans le chat, une
   PR, un commentaire, une capture).
3. Un redéploiement à la fois, dans l'ordre R0 → R1 → R2 → R3 → R4 → R5 (section « Regroupement en 6
   redéploiements » d'ALLUMAGES.md). Ne jamais sauter un contrôle. Attendre « Ready » après chaque Redeploy.
4. Avant les lots B, E, G et H : demander à Maxime de créer la branche de sauvegarde Neon
   (`sauvegarde-avant-rX-AAAAMMJJ`). Si Neon refuse (10 branches sur 10), s'arrêter et le dire.
5. Ne jamais mettre `RETENTION_CLEANUP_MODE`, `DISCORD_THREAD_CLEANUP_MODE` ni `TEAM_CAPTAIN_HANDOVER_MODE` à
   `execute` : simulation seulement, Maxime décidera plus tard.
6. Ne pas allumer `ACCOUNT_DELETION_ENABLED` sans l'accord de Maxime le jour même ; s'il l'accorde, la tester
   UNIQUEMENT avec un compte de test dédié.
7. Ne pas allumer un interrupteur dont la migration n'est pas appliquée (CLAUDE.md, ligne de l'interrupteur) ni
   un interrupteur dont le code est encore dans une PR non fusionnée. Au 28/11 cela concerne :
   `PLAYER_CLASSIFIED_FORUM_RELAY_ENABLED` (PR #639). Les tournois à 5 équipes (#641), les espaces
   d'équipe D5 (#642) et les espaces de soirée D7 (#646) attendent aussi leur fusion : leurs interrupteurs
   peuvent rester tels qu'ils sont, mais leurs essais réels sont à refaire après fusion.
8. Une vérification en échec : retirer SEULEMENT les variables de ce lot, Redeploy, et me rapporter l'erreur
   exacte (Vercel → Logs). Ne rien réparer toi-même dans le code ni dans la base.

ÉTAPE 0 — ÉTAT DES LIEUX (aucune modification)
Liste, pour la Production, chaque interrupteur des lots A1 à J d'ALLUMAGES.md avec sa valeur actuelle :
`true`, autre valeur, ou absent (sans jamais montrer un secret). Signale en particulier :
SESSION_VISIBILITY_ENABLED, DISCORD_BOOSTERS_ENABLED, DISCORD_ROLE_COMMAND_ENABLED,
DISCORD_ROLE_AUTOCREATE_ENABLED, TOWER_TEAM_DAILY_ENABLED, GAME_LEVELS_ENABLED, POTES_FRIENDS_ENABLED.
Rends un tableau « variable | valeur actuelle | lot ». Attends l'accord de Maxime avant l'étape 1.

ÉTAPE 1 — ALLUMER, REDÉPLOIEMENT PAR REDÉPLOIEMENT (R0 à R5)
Pour chaque redéploiement :
a) annonce à Maxime la liste exacte des variables que tu vas poser ;
b) pose-les, Redeploy, attends « Ready » ;
c) fais les « À vérifier » de chaque lot concerné, pendant 30 minutes, et regarde Vercel → Logs (aucune 500) ;
d) remplis une ligne du « Journal des allumages » (lot, date et heure de Paris, branche de sauvegarde,
   vérifications OK ou non, retour arrière fait ou non) et donne-la à Maxime ;
e) n'enchaîne sur le redéploiement suivant qu'avec son accord.

ÉTAPE 2 — FAIRE TESTER PAR DE VRAIS COMPTES
Après chaque redéploiement, prépare pour Maxime la liste des essais réels à faire, en t'appuyant sur
docs/RECETTE_PARCOURS.md (6 parcours) et docs/RECETTE_61_LIGNES.md. Chaque essai se fait avec un compte
NON-ADMIN (par exemple Melah), jamais seulement avec le compte de Maxime. Pour chaque essai, Maxime te rapporte :
ligne du cahier | date et heure | compte utilisé | ce qui a été fait | résultat observé (OK / KO + message) | capture.
Rappels utiles :
- Défis Tower : défi individuel avec `/tower defi` ; défi d'équipe après 18:00 heure de Paris ; dépôt de preuve ;
  vote par un autre membre présent depuis au moins 3 jours.
- Tournois : créer un tournoi avec la case « Annoncer dans le salon des tournois » cochée, puis un autre
  décochée (aucun message Discord attendu) ; préfixer les tournois d'essai par « [TEST] » et les annuler ensuite.
- `/role creer` : seulement un nom de jeu du catalogue (un nom inventé doit être refusé).
- Ne jamais envoyer de message Discord « pour voir » en dehors de ces parcours.

ÉTAPE 3 — RAPPORT FINAL
Un seul tableau : ligne du cahier | interrupteurs | essai fait (date, compte) | résultat | capture | reste à faire.
Plus la liste des interrupteurs laissés éteints et pourquoi. Maxime le transmet à Claude, qui met à jour le
cahier (aucune ligne verte sans essai réel daté par un compte non-admin, ou sans preuve automatisée acceptée par
Maxime selon l'amendement n° 2).
```
