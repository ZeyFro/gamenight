# Cartes exclusives : les gagner (T04)

Les cartes exclusives ne sortent d'aucun booster. On les gagne par un **exploit** (un badge) ou un **étage de la Tour**.

## Pour en ajouter une
1. La carte est importée avec `"exclusive": true` (fichier `data/cartes/<jeu>.json`).
2. Ajoute une ligne dans `data/cartes/exclusives.json`, avec le **code** de la carte :

```json
{
  "mc-029": { "etages": 50 },
  "mc-030": { "badge": "Vétéran" }
}
```

`etages` : étages gagnés depuis toujours sur le serveur. `badge` : nom exact du badge, tel qu'affiché.

## Attribution
`CARD_EXCLUSIVE_UNLOCK_ENABLED="true"` (éteint par défaut, exige `TCG_ENABLED`). Le cron `notification-executor` donne la carte à qui remplit
déjà la condition, puis aux nouveaux, une seule fois par membre et par serveur. Aucun message, aucune XP. Une carte absente, désactivée
ou non exclusive est ignorée et journalisée, comme un nom de badge inconnu. Un passage s'arrête après 35 secondes (le reste passe au
suivant) ; l'erreur d'un joueur ne bloque pas les autres. Éteindre la variable arrête les attributions ; les cartes déjà données restent.

Sans migration : le registre `CardGrantLedger` est réutilisé, avec un identifiant `exclusive:<code>`.
