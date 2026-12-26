# Rang et grade sur Discord (E04)

Le **rang de la Tour** place le membre dans la liste des membres. Le **grade GameNight** colore son pseudo. Chaque membre porte un rôle de chaque famille. GameNight **ne crée, ne renomme et ne supprime aucun rôle** : Maxime crée les rôles ci-dessous, puis déclare leurs identifiants.

## 1. Rôles à créer (à valider par Maxime)

Pour tous : **aucune permission** (tout décocher), **non mentionnable**, aucun réglage dans les salons. De haut en bas, dans cet ordre, sous le rôle du bot GameNight.

| Position | Nom | Couleur | Afficher séparément |
| --- | --- | --- | --- |
| 1 | Tour · Souverain | aucune | oui |
| 2 | Tour · Grande Famille | aucune | oui |
| 3 | Tour · Gardien | aucune | oui |
| 4 | Tour · Examinateur | aucune | oui |
| 5 | Tour · Irrégulier | aucune | oui |
| 6 | Tour · High Ranker | aucune | oui |
| 7 | Tour · Ranker | aucune | oui |
| 8 | Tour · Régulier | aucune | oui |
| 9 | Grade · Légende | `#ac69fa` | non |
| 10 | Grade · Diamant | `#598dcc` | non |
| 11 | Grade · Platine | `#3c9995` | non |
| 12 | Grade · Or | `#b08323` | non |
| 13 | Grade · Argent | `#828b9d` | non |
| 14 | Grade · Bronze | `#b5703c` | non |

**« King of the Tower » n'est pas géré.** C'est le rôle personnel de Maxime : GameNight ne le crée pas, ne le pose pas, ne le retire pas et ne change ni sa couleur ni sa position. Déclaré par erreur, il bloque toute la synchro ; le retour arrière et la suppression de compte le laissent aussi en place. Sur le site, le rang garde son nom ; sur Discord, il s'appelle « Tour · Souverain » (clé « Souverain »). Autres noms possibles : « Tour · Zénith », « Tour · Monarque », « Tour · Couronne ».

**Place dans la liste.** Discord montre un membre dans le groupe de son rôle « affiché séparément » le plus haut, et prend la couleur de son rôle coloré le plus haut. Un rôle du staff placé plus haut garde donc la priorité. Les autres rôles colorés (Régulars, Ranker, Irregular…) doivent être **sous** les grades, ou perdre leur couleur.

**Rôles neufs, pas les anciens.** Les rôles Régulars et Ranker du serveur ouvrent des salons, et le site lit « Irregular » pour donner le grade de prestige. Les faire bouger avec le rang fermerait des salons ou donnerait ce grade : GameNight refuse un rôle qui a un réglage dans un salon ou qui sert déjà ailleurs.

### Couleurs et contraste

Couleur V6 = teinte principale du grade sur le site (`GRADE_ART`, `src/components/v6/GradeBadge.tsx`). Fonds mesurés : `#313338` et `#2b2d31` (sombre), `#ffffff` et `#f2f3f5` (clair). Ce sont des valeurs usuelles des thèmes de Discord, à revoir à l'œil.

| Grade | V6 | Contraste V6 : sombre / clair | Proposée | Contraste proposé : `#313338` / `#2b2d31` / `#ffffff` / `#f2f3f5` |
| --- | --- | --- | --- | --- |
| Bronze | `#b5703c` | 3,2 / 3,5 | `#b5703c` | 3,22 / 3,51 / 3,93 / 3,54 |
| Argent | `#a9b4cc` | 6,1 / 1,9 | `#828b9d` | 3,69 / 4,03 / 3,43 / 3,09 |
| Or | `#e8ac2e` | 6,2 / 1,8 | `#b08323` | 3,68 / 4,02 / 3,43 / 3,09 |
| Platine | `#4fc9c4` | 6,3 / 1,8 | `#3c9995` | 3,72 / 4,06 / 3,40 / 3,06 |
| Diamant | `#6fb0ff` | 5,6 / 2,0 | `#598dcc` | 3,68 / 4,01 / 3,44 / 3,10 |
| Légende | `#b06bff` | 3,9 / 3,0 | `#ac69fa` | 3,71 / 4,04 / 3,41 / 3,07 |

Un rôle n'a qu'une couleur pour les deux thèmes : 4,5:1 des deux côtés est impossible. Les couleurs proposées sont les teintes V6 foncées juste assez pour atteindre **3:1 partout**. **À décider :** Or et Bronze se ressemblent alors davantage. Si presque tout le monde est en thème sombre, les couleurs V6 exactes sont plus belles, mais peu lisibles en clair. Changer une couleur se fait sur Discord, sans toucher au site.

## 2. Interrupteurs

| Variable | Valeur | Effet |
| --- | --- | --- |
| `DISCORD_RANK_ROLES_ENABLED` | `true` | Ouvre `/admin/roles-discord`. Rien n'est écrit. |
| `DISCORD_RANK_ROLES_MODE` | absente ou autre | **Essai** : aperçu seulement. |
| | `execute` | Pose et retire les rôles. |
| | `rollback` | Permet seulement le retour arrière. |
| `DISCORD_RANK_ROLES_MAP` | JSON | Identifiants des rôles, par serveur. |

Il faut aussi `NOTIFICATION_EXECUTOR_ENABLED=true` et le jeton du bot pour écrire. Les rangs demandent `TOWER_CHALLENGES_ENABLED=true` ; sinon ils sont inconnus et ne sont pas touchés. Même règle si les défis de la Tour sont éteints pour ce serveur : aucun rang posé.

```json
{"IDENTIFIANT_DU_SERVEUR":{
  "rangs":{"Régulier":"…","Ranker":"…","High Ranker":"…","Irrégulier":"…","Examinateur":"…","Gardien":"…","Grande Famille":"…","Souverain":"…"},
  "grades":{"Bronze":"…","Argent":"…","Or":"…","Platine":"…","Diamant":"…","Légende":"…"},
  "adoptes":[]
}}
```

Une famille est déclarée en entier ou pas du tout. Un nom écrit deux fois est refusé. **`adoptes`** (facultatif) : identifiants de rôles déclarés dont GameNight peut aussi retirer les exemplaires donnés à la main. Sans cela, il les signale et les laisse.

## 3. Mise en route

1. Valider la liste, créer les 14 rôles, placer le rôle du bot au-dessus, avec « Gérer les rôles ».
2. Mettre `DISCORD_RANK_ROLES_ENABLED` et `DISCORD_RANK_ROLES_MAP`. Ouvrir `/admin/roles-discord`, puis « Aperçu des changements ».
3. Corriger ce qui est signalé en rouge. Vérifier quelques membres.
4. Passer `DISCORD_RANK_ROLES_MODE` à `execute`, puis « Appliquer ce lot » (25 membres), vérifier sur Discord, et continuer lot par lot.
5. Ensuite, planifier `/api/cron/rank-roles-sync` une fois par jour pour suivre les changements.

**Ce que fait un passage planifié.** 25 membres au plus, pour ne pas retarder les annonces de soirée : 15 dont le rang ou le grade a changé, et 10 relus sur Discord pour réparer un rôle retiré à la main ou un membre revenu. Les membres passent à tour de rôle, jour après jour : pour 300 membres, tous les changements en 20 jours au plus et toutes les vérifications en 30 jours. Pour aller plus vite, « Appliquer ce lot » relit et répare tout de suite.

## 4. Ce qui protège le serveur

- Seuls les rôles déclarés sont ajoutés ou retirés. Tout autre rôle est ignoré.
- Blocage complet si un rôle déclaré est absent, plus haut que le bot, d'une intégration, avec une permission, utilisé dans un salon ou déjà réservé. Hauteur du bot et salons sont contrôlés à la mise en file ; ensuite Discord refuse lui-même.
- Écritures par la file existante : le délai demandé par Discord (429) est respecté, un passage interrompu reprend sans double effet.
- La file traite 25 membres par passage ; la suite part au passage suivant de `/api/cron/notification-executor`.
- Membre parti de Discord : rien à faire. Refus pour un membre : lui seul échoue, et un nouveau clic le relance.
- L'aperçu distingue « Discord demande d'attendre » (la reprise est automatique) d'un vrai refus.
- **Profil masqué** : aucun rôle posé. Masquer son profil met en file le retrait des rôles posés par GameNight. Un rôle adopté part aussi, au plus tard à la vérification planifiée.
- Propriétaire du serveur : traité comme les autres (la hiérarchie porte sur le rôle, pas sur la personne). Non vérifié sur un vrai serveur.

## 5. Retour arrière

Chaque pose et chaque retrait est noté dans le journal (`SensitiveOperationLog`, action `discord.rank_role_member`, cible `membre:rôle`). **Ne jamais purger ces lignes à la main** : elles disent quels rôles viennent de GameNight. Elles ne s'affichent pas dans `/admin/journal`, qui garde les clics des administrateurs.

1. « Aperçu du retour arrière » (possible dans tous les modes).
2. Passer `DISCORD_RANK_ROLES_MODE` à `rollback` : la tâche planifiée s'arrête et ne remet rien.
3. « Retirer les rôles de ce lot » (25 membres par clic), puis lot suivant.

Le retour arrière reste possible pour une communauté suspendue ou archivée, tant que le bot est sur le serveur.

Un rôle donné à la main reste en place. Limites :

- Un rôle adopté puis retiré par GameNight n'est pas remis.
- **Cas rare** : Discord ne répond pas pendant une pose, puis quelqu'un donne le même rôle à la main. GameNight croit l'avoir posé et le retirera au retour arrière. L'aperçu l'écrit : « Pose jamais confirmée par Discord ».

### Compte GameNight supprimé

Le retrait de ses rôles est mis en file pendant la suppression, sans la retarder. Son identifiant Discord est gardé dans cette seule demande, puis effacé avec ses lignes du journal dès que le retrait est fait. Les lignes des rôles déjà rendus partent juste après la suppression. En essai, la demande attend. L'identifiant est effacé aussi si Discord refuse, si le serveur est perdu, ou après 30 jours (purge quotidienne, même file éteinte) : les rôles sont alors à retirer à la main, et un refus apparaît dans `/admin/erreurs`.

**Avant d'éteindre `DISCORD_RANK_ROLES_ENABLED`, faire le retour arrière.** Éteint, une suppression de compte ne touche pas au journal : les rôles posés resteraient sur Discord, et les lignes de la personne au journal. Si le journal est illisible, la suppression continue et l'échec apparaît dans `/admin/erreurs`.
