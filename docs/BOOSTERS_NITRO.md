# Soutiens Nitro (boosters)

Flag : `DISCORD_BOOSTERS_ENABLED` (OFF par défaut). Migration `20261118131200_booster_support` (tables `BoosterSupport` et `BoosterSupportSpace`, additives). **Cosmétique + 10 % d'XP** (décision du propriétaire du 30/11/2026, qui remplace « strictement cosmétique » pour ce seul point) : aucun étage Tower, vote, quota ni classement modifié autrement que par l'XP gagnée (voir `BOOSTER_FORBIDDEN`, `src/lib/boost-perks.ts`).

## Fonctionnement

- Cron `GET /api/cron/booster-sync` (`CRON_SECRET`, 503 sans secret, 202 + `after()`, `maxDuration` 60, **aucun cron créé** : cadence externe, par exemple toutes les 30 minutes). Lecture REST `GET /guilds/{id}/members/{id}` (`premium_since`), sans gateway ni intent privilégié, par lots rotatifs de 100 membres actifs de GameNight (les moins récemment vérifiés d'abord). Limite de débit : arrêt du passage. Autre erreur : état inchangé (jamais de retrait sur un doute). Membre parti du serveur (404) : fin de soutien. Un verrou `CronLock` évite deux passages simultanés.
- Chaque changement est enfilé (événement ADMIN `BOOSTER_SUPPORT_SYNC` + livraison BOT, 10 minutes d'idempotence) et exécuté par l'executor (`sync_booster_support`) : **aucun appel Discord en écriture dans le cron**.
- Rôle « Soutien de la Tour » : créé une fois **sans aucune permission** (couleur `#b99aff`), attribué au début du boost, **retiré automatiquement** à la fin (ou si le membre quitte la communauté GameNight).
- Salons : un salon écrit `soutiens-de-la-tour` et un salon vocal « Soutiens de la Tour », invisibles de @everyone, visibles du seul rôle (voir, écrire, lire / se connecter, parler). Retrouvés par nom ; un salon homonyme public ou un rôle homonyme avec permissions n'est jamais adopté (refus `unmanaged`). Aucune suppression. Refus (`capacity`) à 250 rôles ou 500 salons.
- Badge et halo (`BoosterBadge`) : sur son propre profil `/profil` (état stocké, repli sur la lecture Discord en direct si `DISCORD_BOOSTER_ENABLED`) **et**, depuis le 30/11/2026, sur la fiche `/potes/[id]` vue par les autres membres (`loadMemberBoosterState`, état stocké seulement, après le contrôle d'accès `getPoteAccess` / `canViewPote`).
- Exclusifs boosters de la personnalisation (`name-nitro`, `frame-nitro`, `ptitle-supporter`…) : possédés tant que `BoosterSupport.boosting` est vrai (ou droit `booster-support` source BOOSTER) ; la fin du boost les masque sans effacer le choix.
- Mur des soutiens : page `/soutiens` (404 flag fermé), membres actifs boostant, seuls les profils **HIDDEN** exclus, aucun classement.

## Bonus d'XP (B07, 30/11/2026)

- Point unique : `awardXp` (`src/lib/xp-actions.ts`), dans la transaction du gain, après le multiplicateur de série. Lu au moment du gain dans `BoosterSupport` (même communauté, `boosting = true`) : attribution et retrait **automatiques** avec le cron `booster-sync`, **aucune rétroactivité** (les gains passés ne sont ni majorés ni repris).
- Montant : `applyBoosterXpBonus` = montant + 10 % **arrondi à l'entier le plus proche, demi vers le haut** (4 → 4, 5 → 6, 10 → 11, 15 → 17, 20 → 22). Pénalités et montants nuls inchangés. Le gain majoré est écrit tel quel dans `XpEvent.amount` (pas de ligne séparée, pas de migration).
- Hors bonus : backfills, corrections admin (`admin-xp`), achats boutique (débits). Étages Tower : jamais touchés. Classements, niveaux et étages XP ne bougent que par l'XP réellement gagnée.
- Interrupteur : `DISCORD_BOOSTERS_ENABLED` exactement `true` (éteint = aucun bonus).

## C089/D15 — cause du relevé réel du 29-30/11/2026

ZeyFro (booster) voyait son badge, Melah non ; `/soutiens` n'affichait qu'AlexGG. Trois causes cumulées, corrigées :
1. `/potes/[id]` ne rendait **ni badge ni halo** : seul `/profil` (soi-même) appelait `BoosterBadge`, alors que `/boost` annonçait un halo « visible par la communauté ».
2. Le mur filtrait `profileVisibility: { is: null }` : tout membre ayant enregistré une fois son réglage de visibilité (ligne `COMMUNITY`, profil visible) disparaissait du mur. Désormais seuls les profils `HIDDEN` sont exclus.
3. Les exclusifs boosters exigeaient un droit `booster-support` qu'aucun code n'attribuait : aucun cadre booster ne pouvait être équipé, donc vu.

Preuve automatisée : `src/lib/booster-public-xp.integration.test.ts` (échoue sans le correctif). Preuve réelle restante : Melah voit badge, halo et cadre « Cadre Soutien » sur `/potes/<id ZeyFro>`, et ZeyFro figure sur `/soutiens`.

## À faire par Maxime

Activer le flag après les migrations, vérifier que le rôle du bot est au-dessus de « Soutien de la Tour » et qu'il a « Gérer les rôles » et « Gérer les salons », planifier le cron externe. Les rôles/salons créés ne sont jamais supprimés par le code.

## Limites

Lecture par membre GameNight lié (un appel REST chacun) : un booster sans compte GameNight ou sans Membership ACTIVE n'est ni vu ni récompensé. Le délai de prise en compte dépend de la cadence du cron.
