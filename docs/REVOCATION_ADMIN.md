# Révocation d'un administrateur

Procédure pour retirer l'accès d'administration de la plateforme (`/admin`, actions et routes d'administration) à un compte, y compris un compte de secours.

## Principe

Trois sources peuvent faire d'un compte un administrateur :

| Source | Où | Après révocation |
| --- | --- | --- |
| `User.role = ADMIN` | base | remis à `USER` |
| `ADMIN_DISCORD_IDS` (liste de secours, variable d'environnement) | hébergeur | neutralisée pour ce compte par un marqueur en base (`admin.revoke`) tant que le rôle n'est pas remis à `ADMIN` explicitement |
| Rôle `ADMIN` / `OWNER` d'une communauté (`Membership.role`) | base, par serveur Discord | inchangé : ce n'est pas l'administration de la plateforme (à retirer séparément si voulu) |

La décision est prise CÔTÉ SERVEUR à chaque requête, jamais seulement à la connexion : `requireAdmin` (`src/lib/admin.ts`) relit l'utilisateur en base, refuse toute session antérieure à `User.forceReloginAt` (`src/lib/current-user.ts`), puis compare avec `getEffectiveAdminDiscordIds` (`src/lib/admin-revocation.ts`) = `ADMIN_DISCORD_IDS` moins les comptes révoqués. Le proxy (`hasAdminAccess`) applique la même règle avant d'envoyer la page.

## Procédure

1. Se connecter en administrateur (autre que le compte à révoquer) et ouvrir `/admin?tab=reglages`, bloc « Révoquer un administrateur ».
2. Saisir l'identifiant Discord (chiffres) du compte et valider. En une transaction : `User.role` repasse à `USER`, `forceReloginAt` est posé (les sessions du compte sont coupées), et une ligne `admin.revoke` (résultat `ok`, cible = identifiant Discord) est écrite dans le journal des opérations sensibles (lisible sur `/admin/journal`). Un compte listé dans l'environnement mais jamais connecté est révoqué de la même façon (marqueur seul). On ne peut pas se révoquer soi-même.
3. MANUEL, hébergeur (ChatGPT ou Maxime) : retirer l'identifiant de `ADMIN_DISCORD_IDS` dans Vercel puis redéployer. Le marqueur rend ce retrait non urgent pour la sécurité, mais il reste nécessaire pour la propreté (voir « Ce qui reste manuel »).
4. Vérifier : le compte révoqué, session encore ouverte, est renvoyé hors de `/admin` dès la requête suivante (404 du proxy, `requireAdmin` renvoie `null`) ; `/admin/journal` montre la ligne `admin.revoke` ; un autre administrateur garde l'accès.

## Compte de secours

`ADMIN_DISCORD_IDS` autorise la connexion sans Membership (connexion fermée par défaut, S0) et si l'API Discord est indisponible. Pour un compte révoqué, ce passe-droit est supprimé : à la connexion (`src/auth.ts`, `signIn`) il est traité comme un compte ordinaire, donc refusé sans Membership ACTIVE ; et même avec une Membership, il n'a plus l'accès administrateur. Si la lecture des révocations échoue (base indisponible), aucun compte n'est traité comme admin de secours : échec fermé.

## Ré-octroyer

Remettre explicitement `User.role = ADMIN` en base (la révocation ne s'applique qu'au passage par la liste de secours) et, si besoin, remettre `forceReloginAt` à `null`. Le marqueur `admin.revoke` reste dans le journal (conservé) : un retour par la seule variable d'environnement ne suffit pas.

## Ce qui reste manuel

- Retirer l'identifiant de `ADMIN_DISCORD_IDS` chez l'hébergeur (la variable d'environnement n'est pas modifiable par l'application). Le retrait dans ADMIN_DISCORD_IDS reste la vraie fin de la révocation.
- Rôles de communauté (`Membership.role`) et arbitres Tower du compte, si l'on veut aussi les retirer.
- Les autres secrets (`CRON_SECRET`, `FORCE_RELOGIN_SECRET`…) ne dépendent pas du compte ; les renouveler seulement si l'administrateur en avait connaissance.

## Limite connue et décision proposée

Le marqueur de révocation réutilise la table existante `SensitiveOperationLog` (aucune migration). Une colonne dédiée (ex. `User.adminRevokedAt`) serait plus propre et ne dépendrait pas d'un journal ; elle exige une migration additive, non faite ici : décision de Maxime.
