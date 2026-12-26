# Quels rôles un membre peut prendre (`/role`, `/profil/roles`)

Refus par défaut (#1098, #1099). `/role` (commande, autocomplétion, retrait, création) n'agit que sur un **rôle de jeu** :

- coché dans `/admin/roles-de-jeu`, **ou** rangé sous le séparateur « ━━ JEUX ━━ », **ou** portant le nom d'un jeu du catalogue ;
- et jamais : technique ou avec permission, `Tour · …`, `Grade · …`, Irregular, Ranker, High Ranker, Régulars,
  champion de saison, soutien, rôle d'une équipe (réservé par son nom ou par son identifiant).

Effet visible : un ancien rôle sans lien avec un jeu (ambiance, alias) n'est plus donné par `/role`. Pour le rouvrir,
coche-le dans `/admin/roles-de-jeu`.

Les rôles déjà pris à tort ne sont pas retirés automatiquement : vérifie sur Discord qui porte les rôles réservés.
Les rôles déclarés dans `DISCORD_RANK_ROLES_MAP` sont réservés par leur identifiant, même renommés.
