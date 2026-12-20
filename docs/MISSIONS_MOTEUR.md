# Moteur des missions (R08, PR 1 et 2)

Backend seul : rien n'est branché, aucune page, route ni cron. L'interrupteur `MISSIONS_ENABLED` et la progression arrivent en PR4, le coffre de complétion en PR3.

## Périodes
- Jour : jour civil Europe/Paris (`AAAA-MM-JJ`), jours de 23 h et 25 h inclus.
- Semaine : semaine ISO 8601, du lundi 00:00 au dimanche, heure de Paris (`AAAA-Www`).
- Missions du jour et de la semaine sont SÉPARÉES : portées `DAILY` / `WEEKLY` et emplacements distincts.

## Génération paresseuse
- `ensureMissionsForUser` crée les missions de la période courante à la lecture (`getCurrentMissions`), sans cron.
- Idempotente : verrou par (communauté, membre), clé unique (communauté, membre, portée, période, emplacement) et insertion sans doublon. Un rejeu ou des appels concurrents donnent les mêmes lignes.
- Une période qui a déjà des missions pour une portée n'est plus modifiée : pas de reroll, une mission terminée n'est pas régénérée.
- Membre sans Membership ACTIVE dans la communauté : refus `{ ok: false }`, aucune écriture.

## Tirage
- Jusqu'à 3 missions du jour et 3 de la semaine, tirage pondéré, jamais deux fois le même type dans une période.
- Cible tirée dans la plage du type et de la portée (catalogue, `src/lib/missions/catalog.ts`). Générateur aléatoire injecté : tests déterministes.
- Types éligibles selon deux paramètres passés par l'appelant : `steamShared` (Steam lié et réglage de partage activé) et `tcgUsable` (jeu de cartes utilisable). Le module ne lit aucune variable d'environnement.
- Peu de types éligibles : on accepte MOINS de 3 missions (par exemple sans Steam partagé ni cartes, seule « soirée validée » est proposée). Aucun nouveau signal de suivi n'est inventé pour combler.

## Aucune punition
Une mission non terminée à la fin de sa période reste telle quelle : pas de statut d'échec, pas de série qui casse, rien de supprimé, aucun solde touché. La période suivante génère simplement de nouvelles missions.

## À venir
PR3 : coffre de complétion. PR4 : interrupteur et branchement de la progression sur les signaux existants (temps Steam, partie détectée, soirée validée, booster ouvert, recyclage, fabrication, échange).
