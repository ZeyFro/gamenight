# Moteur des missions (R08, PR 1 à 4)

Backend seul : aucune page, route ni cron. Interrupteur `MISSIONS_ENABLED` (éteint par défaut, helper unique `src/lib/missions/config.ts`) : éteint, la progression ne fait rien.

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

## Progression (PR 4)
- `recordMissionProgress(userId, communityId, type, quantité, now)` (`progress-service.ts`) incrémente les missions ACTIVES du type, de la période courante, dans la portée jour ET semaine (séparées), bornées à la cible ; ACTIVE → COMPLETED idempotent, une mission terminée ne bouge plus, une période passée n'est jamais modifiée.
- Génération à la volée : si le joueur n'a pas encore ses missions de la période, elles sont tirées puis incrémentées (la première action du jour compte). Membre sans Membership ACTIVE : rien n'est écrit. Types Steam : seulement si Steam est lié et `steamPlayXpEnabled` allumé, sinon aucune écriture ni génération.
- Les services hôtes appellent `trackMissionProgress` (`hooks.ts`, enveloppe `runMissionsHook`) APRÈS l'évènement, jamais sur un rejeu : une panne est journalisée et ne fait jamais échouer l'évènement. L'import du service est dynamique (évite un cycle avec le service de boosters).
- Branchements (aucun nouveau tracking) :
  - minutes Steam : minutes créditées par l'échantillon (`processUser`, `steam-play-xp.ts`) ;
  - partie détectée : gain `party:` NOUVEAU du ledger (`awardParties`) ; un rejeu du cron ne recompte pas ;
  - soirée validée : gain `SESSION_VALIDATED_BONUS` NOUVEAU de chaque joueur (`awardSessionValidatedBonus`) ;
  - booster ouvert : `openBooster` réussi ; cartes recyclées : `recycleDuplicates` réussi (nombre d'exemplaires) ; fabrication : `craftCard` réussi ; échange : `executeCardTrade` réussi, les deux participants.
- Cas limites : un gain d'XP refusé par un plafond (glissant, quotidien) ne fait pas avancer la mission (soirée validée, partie) ; les minutes Steam sont celles créditées par le plafond de l'échantillon, pas le temps brut ; aucun rattrapage d'un évènement antérieur à l'allumage.
- Coffre (PR 3) : `claimDailyChest(userId, communityId, now, { tcgUsable })`, +1 booster T04 une fois par jour, exige `TCG_ENABLED`.
