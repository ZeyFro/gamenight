# Votes de preuves Tower sur Discord (`TOWER_DISCORD_VOTES_ENABLED`)

OFF par défaut, sans migration. S'ajoute aux annonces de preuve : exige `TOWER_CHALLENGES_ENABLED`, `TOWER_DISCORD_ANNOUNCE_ENABLED`, `NOTIFICATION_EXECUTOR_ENABLED`, `TOWER_DISCORD_GUILD_ID` et `TOWER_DISCORD_CHANNEL_ID`. Éteint, le comportement antérieur est inchangé (un seul vote définitif, boutons « Valider » / « Refuser »).

## Ce que le drapeau change
- **Message public** : boutons ✅ Valider / ❌ Refuser. Chaque vote, modification de vote, prolongation et règlement met en file une édition du même message (créneau `…:TOWER:<tentative>:proof`, opération `EDIT`) ; le contenu est relu à l'envoi, une rafale de votes se réduit à la dernière édition. Le message affiche le nombre de votants, jamais le détail pour/contre. Au règlement (validée, refusée, clos sans quorum) les boutons disparaissent.
- **Un fil par preuve** : créé depuis le message public (créneau `…:proof-thread`, une fois par soumission, avec le rang de resoumission de #465), archivage automatique 3 jours.
- **Votants** : membre actif de la communauté avec au moins 3 jours d'ancienneté (`Membership.joinedAt`). Ni auto-vote, ni vote d'un participant de l'équipe concernée, un seul vote par personne.
- **Vote modifiable** jusqu'à l'échéance (24 h, plus la prolongation unique de 24 h sans quorum, règles de #465). Le `createdAt` d'origine est conservé : le décompte du quorum ne change pas. L'échéance dépassée, la modification est refusée (`CLOSED`).

## Limites connues
- L'ancienneté est celle de la Membership GameNight, pas la date d'arrivée sur le serveur Discord (non stockée ; la lire demanderait un appel REST par votant).
- Si l'annonce publique n'a jamais été mise en file (annonces éteintes à la soumission), aucune édition n'est créée.
- Aucune écriture Discord directe : tout passe par la file et l'executor (`edit_channel_message`, `create_thread`).

## Dépendance
Fondée sur les règles de #465 (`voteExtendedAt`, `quorumResubmissions`, créneau `:rN`) : **à fusionner après #465**.

## Proposition à valider par Maxime : clôture anticipée en validation (`TOWER_VOTE_EARLY_CLOSE_ENABLED`)

**Ne pas allumer sans l'accord de Maxime.** Interrupteur éteint par défaut (valeur exacte `true`), sans migration (`src/lib/tower-challenge-voting.ts`, option `earlyClose` de `evaluateChallengeVote`). Il n'est volontairement pas encore dans l'inventaire de [ALLUMAGES.md](ALLUMAGES.md) ni dans `.env.example` (le dépôt interdit leur édition aux agents et un test exige que toute variable de l'inventaire figure dans `.env.example`) : à ajouter aux deux si la proposition est acceptée.

- **Règle** : une preuve est validée dès **1 h** après l'ouverture du vote quand le quorum (1 votant distinct de l'auteur) est atteint **et qu'aucun vote ❌ n'est présent**, au lieu d'attendre 24 h. Un seul ❌ garde le vote ouvert jusqu'à l'échéance normale ; jamais pendant la prolongation de 24 h ; sans votant, rien. La clôture est faite par le cron `notification-executor` ou par « Voir le résultat » ; le plafond quotidien de récompenses est inchangé.
- **Risque** : deux amis (l'auteur et un votant complice) peuvent se valider mutuellement en une heure, sans contradiction possible ensuite. Mesures possibles : quorum de 2 pour l'anticipation, délai plus long, exclusion des paires qui se valident mutuellement, limite par jour.

## Défis simples : tirage annoncé, preuve du site, vote partagé (lot 2)

- **Tirage** (site ET `/tower defi`, dans `claimSoloTowerChallenge`) : événement `TOWER_CHALLENGE_DRAWN` (moment marquant public) → message « 🎲 @joueur a tiré le défi : … » dans ⚡・épreuves (`TOWER_DISCORD_CHANNEL_ID`, serveur `TOWER_DISCORD_GUILD_ID`, mêmes interrupteurs que les preuves). `allowedMentions` = `{ parse: [], users: [joueur] }` : jamais @everyone, @here ni rôle. Salon non configuré = aucun message, aucune erreur ; un rejeu du même tirage n'en publie pas un second.
- **Preuve depuis le site** (page Tower, 3 étapes) : jusqu'à 3 images, ajoutées une par une (3 Mo chacune, JPEG/PNG/WebP/GIF, type lu dans les octets du fichier, pas l'extension), stockées dans le Blob PRIVÉ de la galerie (`SESSION_MEDIA_BLOB_TOKEN`, préfixe `tower-proofs/`), par l'AUTEUR seul d'un défi solo. L'envoi pose `proofImages`, écrit le marqueur `0` dans `proofChannelId`/`proofMessageId` (la contrainte de base exige les deux dès qu'une preuve existe ; `0` n'est jamais un identifiant Discord valide), ajoute le code de preuve au texte et met en file l'annonce habituelle : le bot publie le message de vote (embeds regroupés, une image chacun, liens SIGNÉS `/api/tower/proof-image/…?s=`) puis crée le fil depuis ce message (`TOWER_DISCORD_VOTES_ENABLED`).
- **Vote** : site et Discord appellent la MÊME fonction `voteTowerChallenge` ; clé unique `(attemptId, userId)` : un vote par personne, modifiable seulement quand les votes Discord sont allumés. Règles inchangées (3 jours d'ancienneté, auteur exclu, quorum, clôture). Onglet « À valider » (`/tower?onglet=a-valider`) et bloc d'accueil « N défis attendent ton vote ».
- **Rétention** : `purgeTowerProofImagesBatch` (cron de rétention) vide `proofImages` et supprime les fichiers 7 jours après la fin du défi (jamais pendant un vote) ; la suppression de compte supprime aussi ces fichiers.
- **Limite connue** : après la purge, l'aperçu des images dans l'ancien message Discord peut disparaître (le cache Discord peut le garder un moment).
