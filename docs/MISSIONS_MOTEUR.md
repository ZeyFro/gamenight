# Moteur des missions (R08, PR 1 à 4)

Backend seul : aucune page, route ni cron. Interrupteur `MISSIONS_ENABLED` (éteint par défaut, helper unique `src/lib/missions/config.ts`) : éteint, la progression ne fait rien, et `ensureMissionsForUser`, `getCurrentMissions`, `claimDailyChest` et `claimWeeklyChest` refusent (« Les missions ne sont pas encore ouvertes. », `{ ok: false }`) sans rien générer ni écrire.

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
- Éligibilité selon l'état RÉEL du joueur au moment du tirage, calculé par `missionContext` (`mission-service.ts`, requêtes groupées, faits purs dans `context-rules.ts`) ; le catalogue et le tirage restent purs. Un tirage déjà fait n'est jamais recalculé.
- Peu de types éligibles : on accepte MOINS de 3 missions (voir le tableau de faisabilité). Aucun nouveau signal de suivi n'est inventé pour combler.

### Catalogue (poids, cibles, éligibilité)
| Type | Jour (poids, cibles) | Semaine (poids, cibles) | Éligible si |
|---|---|---|---|
| `STEAM_PLAY_MINUTES` Jouer N minutes sur Steam | 4 · 30 à 120 (pas 30) | 4 · 180 à 600 (pas 60) | `STEAM_PLAY_XP_ENABLED` allumé ET Steam lié ET partage activé |
| `STEAM_PARTY` Lancer N parties avec des potes | — | 3 · 2 à 4 | idem Steam |
| `SESSION_VALIDATED` Faire N soirées validées | — | 3 · 1 à 2 | toujours |
| `BOOSTER_OPENED` Ouvrir N boosters | 4 · 1 | 4 · 2 à 5 | TCG utilisable |
| `CARD_RECYCLED` Recycler N cartes | 2 · 2 à 6 (pas 2) | 3 · 6 à 20 (pas 2) | TCG utilisable ET au moins autant de doublons recyclables que la cible MINIMALE de la portée (2 / 6) ; compte les exemplaires en trop, la dernière copie est gardée |
| `CARD_CRAFTED` Fabriquer N carte | — | 2 · 1 | TCG utilisable ET fragments suffisants pour au moins une carte active non exclusive (10 / 50 / 200 / 1 000 selon la rareté) |
| `CARD_TRADED` Réaliser N échange | — | 2 · 1 | TCG utilisable ET au moins un ami ACCEPTED membre actif de la communauté ET au moins un doublon échangeable (non exclusif) |

- **Jour ≠ semaine** : « soirée validée » et « partie avec des potes » ne sont plus tirées au jour (décision du propriétaire) ; elles restent hebdomadaires avec leurs poids. Les missions du jour déjà tirées avant ce changement ne sont pas modifiées (aucun rattrapage) et continuent de progresser.
- Une rareté sans barème (Mythique, Sommet) n'est ni recyclable ni fabricable : ses doublons ne comptent pas pour le recyclage et ses cartes ne comptent pas pour la fabrication ; elles restent échangeables.
- `steamShared` (`MissionContext`) = `isSteamPlayXpEnabled()` ET `sharesSteamActivity(user)`.

### Faisabilité des missions du jour (solo)
| Profil | Types du jour éligibles | Missions du jour |
|---|---|---|
| Sans Steam, sans TCG | aucun | 0 |
| Steam seul | minutes Steam | 1 |
| TCG seul, sans doublon | booster | 1 |
| TCG seul, avec doublons (≥ 2) | booster, recyclage | 2 |
| Steam + TCG, sans doublon | minutes Steam, booster | 2 |
| Steam + TCG, avec doublons | minutes Steam, booster, recyclage | 3 |

Seul le dernier profil atteint 3 missions du jour. Types solo à ajouter (proposition, hors de cette PR, à valider) : voir la description de la PR C. Avec 0 mission du jour, le coffre n'est pas ouvrable (au moins une mission exigée).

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
- Coffre (PR 3) : `claimDailyChest(userId, communityId, now, { tcgUsable })`, +1 booster T04 une fois par jour, exige `MISSIONS_ENABLED` ET `TCG_ENABLED` (en plus de `tcgUsable` fourni par l'appelant) ; refus en français sans aucune écriture sinon.

## Coffre hebdomadaire par paliers (PR D)
`claimWeeklyChest(userId, communityId, now, { tcgUsable })` (`mission-service.ts`, règles pures dans `chest-rules.ts`). Aucune migration : source de registre `MISSION_CHEST` existante. Mêmes garde-fous que le coffre du jour (`MISSIONS_ENABLED`, `TCG_ENABLED`, `tcgUsable`, membre ACTIF, verrous, transaction) ; interrupteurs inchangés, tous éteints.

| Missions de la semaine (n) | Palier 1 | Palier 2 |
|---|---|---|
| 0 | pas de coffre | — |
| 1 | 1 sur 1 → 1 booster | (aucun : un seul booster) |
| 2 | 1 sur 2 → 1 booster | 2 sur 2 → +1 booster |
| 3 | 2 sur 3 → 1 booster | 3 sur 3 → +1 booster |

- Règle générale : palier 1 = max(1, arrondi(2n/3)) ; palier 2 = n, seulement s'il exige plus que le palier 1.
- Clés de registre : `weekly:AAAA-Www:p1` et `weekly:AAAA-Www:p2` (semaine ISO Paris ; 2026-W53 = 28/12/2026 → 03/01/2027, la période tient dans `VarChar(10)`).
- Un appel crédite en UNE transaction tous les paliers atteints non encore ouverts. Rejeu = aucun double crédit ; appels concurrents = un seul crédit par palier (verrou membre, verrou missions, clé unique).
- `getCurrentMissions` renvoie `weeklyChest` : `{ total, completed, tiers: [{ tier, required, progress, state }] }`, `state` = `LOCKED` / `CLAIMABLE` / `CLAIMED`. Lecture seule.
- Un coffre d'une semaine passée n'est plus ouvrable (perdu au lundi 00:00 Paris, sans trace ni pénalité). Aucune punition : un palier non atteint ne retire rien.
