# Partie détectée en vocal (R03)

Interrupteur `VOICE_PARTY_ENABLED` : exactement `true`, **éteint par défaut**. Sans effet si `VOICE_PRESENCE_ENABLED` n'est pas `true`.

## Règle
Pendant une soirée, au moins 2 membres ayant donné leur accord vocal, dans le même salon, forment une partie.
- Tous les joueurs d'une partie se sont croisés deux à deux : A avec B puis B avec C font deux parties.
  Le temps partagé par ceux qui restent est conservé : deux lignes peuvent donc se chevaucher (A, B, C puis A, B, D).
- Une partie n'apparaît qu'une fois terminée (le vocal n'est enregistré qu'au départ du salon).
- Chaque joueur compté a passé au moins 15 minutes avec un autre joueur compté.
- Une coupure de 5 minutes au plus ne coupe pas la partie ; la coupure n'est pas comptée.
- La durée affichée est un minimum (mesures partielles et lacunes non estimées).

Les deux seuils sont des valeurs proposées (`src/lib/voice-party.ts`).

## Données
Aucune table, aucune migration, aucune collecte en plus : la partie est calculée à la lecture depuis `SessionVoicePresenceInterval`,
écrit par le worker existant (`docker/voice-worker`, inchangé). Elle disparaît donc avec ses intervalles : retrait de l'accord,
annulation de la soirée, suppression du compte, ou 30 jours. L'export du compte contient déjà ces intervalles.

Comptent seulement les membres actifs du serveur de la soirée. Un profil masqué ne compte pas pour les autres.

## Qui voit quoi
Sur la page de la soirée, dans « Présence vocale Discord ». Le créateur et les admins invités voient les noms ; un autre invité ne
voit que les parties où il était, avec le début, la durée et le nombre de membres de son seul temps de présence.
Allumé, le texte d'accord précise que les mesures servent aussi à savoir qui était avec qui.

## XP
**Aucune.** La collecte n'existe que pendant une soirée, qui donne déjà son XP : aucun gain en plus, donc aucun doublon possible
avec la soirée ni avec Steam.

## Retour arrière
Éteindre la variable.
