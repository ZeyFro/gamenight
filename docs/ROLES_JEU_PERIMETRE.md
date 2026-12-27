# Quels rôles un membre peut prendre (`/role`, `/profil/roles`)

Refus par défaut (#1098, #1099). `/role` (commande, autocomplétion, retrait, création) n'agit que sur un **rôle de jeu** :

- coché dans `/admin/roles-de-jeu`, **ou** rangé sous le séparateur « ━━ JEUX ━━ », **ou** créé par `/role` lui-même ;
- et jamais : technique ou avec permission, `Tour · …`, `Grade · …`, Irregular, Ranker, High Ranker, Régulars,
  champion de saison, soutien, rôle d'une équipe (réservé par son nom ou par son identifiant).

Effet visible : un rôle existant qui n'est ni coché ni rangé sous « ━━ JEUX ━━ » n'est pas donné par `/role`, même
s'il porte le nom d'un jeu. Pour l'ouvrir, range-le sous le séparateur ou coche-le dans `/admin/roles-de-jeu`.

Les rôles déjà pris à tort ne sont pas retirés automatiquement : vérifie sur Discord qui porte les rôles réservés.
Les rôles déclarés dans `DISCORD_RANK_ROLES_MAP` sont réservés par leur identifiant, même renommés.
