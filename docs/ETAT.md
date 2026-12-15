# État d'avancement : seule source de vérité

> Mis à jour le 14/12/2026. **Ce fichier remplace tout autre relevé d'avancement.** Les statuts de [CAHIER_FINAL.md](CAHIER_FINAL.md) décrivent les exigences ; ici, une ligne = un élément, son statut réel et sa preuve.

<!-- Ne pas modifier la ligne ci-dessous à la main : `npm run etat:compteur` la recalcule, et le test `src/lib/etat-compteur.test.ts` échoue si elle est fausse. -->
**Compteurs : ✅ 180 / 186 (hors 🚫 14) · 🟡 6 · ❌ 0 · ⬜ 0**

**« 100 % » (décision de Maxime du 29/11)** = tous les éléments restants du cahier en ✅ (les lignes 🚫 sont « Hors cahier : après le serveur maison »).

**Journal et relevés bruts** : [docs/journal/2026-11-30-operateur.md](journal/2026-11-30-operateur.md) (SELECT collés, inventaires, opérations du 30/11, relevés C050 et recette du 01/12).
**Lignes ✅ et leurs preuves** : [docs/ETAT_VERT.md](ETAT_VERT.md). Ce fichier-ci ne garde que les lignes non ✅ ; le compteur ci-dessus est calculé sur les deux.

## Règle commune à tous les agents (Claude Code, Codex, ChatGPT, IA locales)
1. Lire ce fichier avant toute action.
2. Ne jamais refaire une ligne ✅.
3. Ne passer une ligne en ✅ que si le résultat attendu de [PROCEDURES_PREUVES.md](PROCEDURES_PREUVES.md) est observé en entier, avec date, compte et preuve.
4. Finir CHAQUE session par la mise à jour de ce fichier. Un agent sans accès en écriture termine par un « BLOC ETAT » : les lignes prêtes à coller, que ChatGPT pousse telles quelles.
5. Toute nouvelle découverte (bug, constat) = nouvelle ligne.

**Statuts** : ✅ vert · 🟡 partiel · ❌ KO · ⬜ non testé · 🚫 retiré.

**Notes de lecture**
- Les 20 lignes vertes au 29/11 communiquées par Maxime (C001, C007, C021, C030, C031, C035, C036, C037, C038, C039, C040, C044, C076, C077, C081, C084, C090, C091, C104, C128) sont ✅ ; C059, C078 et C020 sont 🟡 (vote ZeyFro attendu) ; au relevé des 29-30/11, C020 passe ✅, C059 et C078 restent 🟡 (résultat du vote à la clôture). Les autres statuts sont repris de [CAHIER_FINAL.md](CAHIER_FINAL.md) : « ✅ Fait » → ✅, « Partiel » → 🟡, tout le reste → ⬜ (preuve automatisée prête mais contrôle réel restant = ⬜).
- La colonne Source indique « RECETTE_61 » quand l'ID est cité dans les groupes A, B ou C de [RECETTE_61_LIGNES.md](RECETTE_61_LIGNES.md) (63 identifiants cités pour 61 lignes annoncées : deux sont des renvois, à corriger).
- Date, agent et compte sont « — » tant que la source ne les donne pas : ne jamais les inventer.

## Note de session 14/12/2026 (soir)

- Source : relevé de recette du 14/12 transmis par le principal. L’issue #679 ne contient aucun « BLOC ETAT » du 13 ou du 14/12 (dernier commentaire du 10/12).
- ✅ : A29, A31 (critère « Reste » de la ligne observé le 14/12, déplacées dans ETAT_VERT.md).
- 🚫 : C080, C099 sur décision de Maxime du 14/12.
- Restent 🟡 faute d’étapes observées en entier (règle 3) : A16 (vitrine et Panthéon), C008 (Ranker / High Ranker seulement en tests), C020 (captures et second remplacement refusé), C125 (étapes 2 et 3 du 14/12 et captures). S07 passe de ⬜ à 🟡 (rotation non tranchée). C008 passe de ❌ à 🟡.
- Mises à jour 🟡 : D09, C079, C083.
- Hors périmètre, non touchées : C029, C059, C078.
- Demande de passage en ✅ de C008, C020, C125, A16 et S07 (validation annoncée par le principal, « Maxime 14/12/2026 21h20 ») : **non appliquée**. Aucune validation écrite de Maxime n'est retrouvée dans l'issue #679 (aucun commentaire daté du 14/12 ; dernier commentaire du 10/12), et un message d'agent ne vaut pas validation. Les cinq lignes restent 🟡 ; elles passeront en ✅ dès qu'une validation écrite de Maxime, traçable, est consignée, avec les écarts qu'elle assume.

## Hors cahier : après le serveur maison (🚫)
VIP payant (C103), IA du bot (C096, C097, C098), bot permanent : détection d'activité Discord et du vocal (C101), bannière du serveur Discord (C108, C111, C112 — décision Maxime du 01/12 : dépendante des boosts du serveur, à reprendre si le niveau 2 est atteint). Reste DANS le cahier : traduction (C095). Import automatique des rangs (C102) retiré le 04/12 (décision de Maxime). Boosters Nitro : +10 % d'XP en plus du cosmétique (le futur VIP devra rester au-dessus).

## Tableau (lignes non ✅)

| ID | Élément | Source | Statut | Date (Paris) | Agent | Compte | Preuve | Reste |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| C029 | Animation : réussites marquantes, exploits insolites, distinctions humoristiques, résulta… | CAHIER_FINAL + RECETTE_61 | 🟡 | 01/12/2026 | Recette / IA MAIN | ZeyFro | Preuve auto : `community-highlights.integration.test.ts` couvre la lecture/isolation du musée ; PR #760 vérifie le rendu FAME avec trophée et titre d’exploit. | Reste : constater un exploit réel dans le palmarès et l’envoi Discord. |
| C059 | Bot : commandes, boutons, menus, défis, preuves, votes, progression, événements, notifica… | CAHIER_FINAL + RECETTE_61 | 🟡 | 30/11/2026 | Testeur navigateur | ZeyFro | Vote ZeyFro OK : compteur édité dans le même message, sans doublon, fil créé, 2e clic = « Ton vote est enregistré » ; Réponses Discord observées le 25/11 ; procédure : PROCEDURES_PREUVES.md § C059 | Résultat du vote à la clôture : l'échéance se compte depuis le dépôt de la preuve (+24 h, +24 h une fois sans quorum), « 1 déc. 22:14 » = règle voulue, voir PROCEDURES_PREUVES.md § C059 ; vérifier `submittedAt` en base |
| C078 | Votes de preuves dans Discord : boutons ✅/❌, fil par preuve, votants ≥ 3 jours [#476] | CAHIER_FINAL + RECETTE_61 | 🟡 | 30/11/2026 | Testeur navigateur | Melah<3 + ZeyFro | Bouton « Remplacer » jamais vu : aucun défi n'exige de jeu précis ; vote ZeyFro observé (voir C059) ; Preuve automatisée : `lib/tower-discord-votes.integration.test.ts` (2 tests C078 ajoutés), `lib/tower-challen… ; **B06 (30/11, Claude Code)** : cause du bouton jamais vu = aucun moyen de déclarer […] ([journal complet](journal/2026-11-30-operateur.md#preuves-intégrales-des-lignes-non-✅)) | Non testé les 13–14/12 (commandes `/tower-admin`). Résultat du vote à la clôture (30/11 22:36). B06 : réenregistrer les commandes, puis ZeyFro tape `/tower-admin ajouter titre:[TEST] Jeu exigé — Deadlock consigne:[TEST] Joue une partie de Deadlock et partage une capture de l'écran de fin […] ([journal](journal/2026-11-30-operateur.md#preuves-intégrales-des-lignes-non-✅)) |
| C079 | Validation automatique Steam, repli sur le vote, « Signaler un doute » [#484] | CAHIER_FINAL + RECETTE_61 | 🟡 | 14/12/2026 | Testeur navigateur | ZeyFro | Steam de ZeyFro lié, bibliothèque publique, synchro OK ; Preuve automatisée : `lib/tower-steam-measure.integration.test.ts` (5 tests, 3 utilisateurs, API simulée) ; [… ; commande documentée (30/11, Claude Code) : ACTIVATION_TOUR.md « Commandes du catalogue » 14/12 : défi mesurable [TEST] C079 créé, non tiré. | 14/12 : défi mesurable [TEST] C079 créé, non tiré ; aucun défi mesurable attribué, donc aucune validation automatique observée. Réenregistrer les commandes, puis ZeyFro tape `/tower-admin ajouter-mesure titre:[TEST] Steam — 30 minutes consigne:[TEST] Joue 30 minutes à Deadlock depuis l'attribution du défi. Validation automatique par […] ([journal](journal/2026-11-30-operateur.md#preuves-intégrales-des-lignes-non-✅)) |
| C080 | Soirées publique / candidature / privée, liste d'attente, espace temporaire [#480] | CAHIER_FINAL + RECETTE_61 | 🚫 | 14/12/2026 | Maxime | — | — | Décision de Maxime du 14/12 : retiré, hors cahier (après le serveur maison). Contexte conservé (05/12) : création privée, invitation, vote, clôture, places à 2 et annulation réalisées ; liste d’attente non testée. |
| C083 | /projet : organisateur, date de fin, fils, archivage à 7 jours [#485] | CAHIER_FINAL + RECETTE_61 | 🟡 | 14/12/2026 | Recette / IA MAIN | Melah<3 + ZeyFro | Preuve auto : PR #759 vérifie qu’une validation enfile la synchronisation du participant ; `project-space-service.test.ts` vérifie le fil privé et l’ajout de tous les membres au premier sync. 14/12 : projet [TEST] Melah C083 clos le 10/12 ; archivage attendu le 17/12, pas encore constaté. | Reste : constater le fil privé Discord après la première validation et l’archivage à 7 jours. Le 14/12 : archivage attendu le 17/12, non constaté. |
| C096 | Concierge IA | CAHIER_FINAL | 🚫 | — | — | — | — | Hors cahier : après le serveur maison (décision du 29/11) |
| C097 | IA pour les contenus | CAHIER_FINAL | 🚫 | — | — | — | — | Hors cahier : après le serveur maison (décision du 29/11) |
| C098 | Validation IA des preuves | CAHIER_FINAL | 🚫 | — | — | — | — | Hors cahier : après le serveur maison (décision du 29/11) |
| C099 | Discord Activities | CAHIER_FINAL | 🚫 | 14/12/2026 | Maxime | — | — | Décision de Maxime du 14/12 : retiré, hors cahier (après le serveur maison). Contexte conservé : version minimale derrière `DISCORD_GAME_VOTE_ACTIVITY_ENABLED` (page `/discord/activity`), test `today-session.integration.test.ts` ; validation dans le client Discord jamais faite. |
| C101 | Bot gateway permanent (activité Discord, temps en vocal, « 3 membres jouent à X ») | CAHIER_FINAL | 🚫 | — | — | — | — | Hors cahier : après le serveur maison (décision du 29/11) |
| C102 | Rangs importés via API officielles (Riot, Hypixel) | CAHIER_FINAL | 🚫 | 04/12/2026 | — | — | — | Hors cahier : décision de Maxime du 04/12 (pas d’agrégateur gratuit couvrant tous les jeux, clés Riot/Hypixel soumises à validation) ; code et interrupteur conservés, non utilisés au lancement. |
| D3-EQUIPE | XP d'équipe propre (progression collective indépendante, décision D3 du 16/11, docs/DECISIONS_BOOSTER_20261116.md) | DECISIONS_BOOSTER_20261116 | 🚫 | 04/12/2026 | Maxime | — | Décision de Maxime du 04/12 : retiré, Maxime garde la somme des XP des membres (XP individuelle et étages inchangés, aucun modèle d'XP collectif d'équipe à créer) | — |
| Q8 | Suivi du temps vocal (4 migrations vocales, VOICE_PRESENCE_ENABLED, lot H) | REPONSES_MAXIME | 🚫 | 04/12/2026 | Maxime | — | Décision de Maxime du 04/12 : retiré comme C101. À faire par ChatGPT : éteindre VOICE_PRESENCE_ENABLED en Production | — |
| C103 | VIP payant cosmétique et confort | CAHIER_FINAL | 🚫 | — | — | — | — | Hors cahier : après le serveur maison (décision du 29/11) |
| C108 | Principes d'organisation (noms, emojis, mobile, pas de salons vides, fils et panneaux) | CAHIER_FINAL + RECETTE_61 | 🚫 | — | — | — | — | Hors cahier : décision Maxime : bannière dépendante des boosts du serveur, à reprendre si le niveau 2 est atteint (01/12) |
| C111 | Direction artistique (Tower of God, science-fiction, holographique, humour) | CAHIER_FINAL + RECETTE_61 | 🚫 | — | — | — | — | Hors cahier : décision Maxime : bannière dépendante des boosts du serveur, à reprendre si le niveau 2 est atteint (01/12) |
| C112 | Éléments visuels à harmoniser (icône, bannière, cartes, classements, annonces) | CAHIER_FINAL + RECETTE_61 | 🚫 | — | — | — | — | Hors cahier : décision Maxime : bannière dépendante des boosts du serveur, à reprendre si le niveau 2 est atteint (01/12) |
| C121 | Appy : conserver son rôle dans les candidatures | CAHIER_FINAL + RECETTE_61 | 🚫 | 04/12/2026 | — | — | — | Hors cahier : décision de Maxime du 04/12 — Appy retiré, les candidatures d'équipe passent par GameNight. |
| C127 | Développement communautaire (soirées hebdomadaires, créateurs, partenariats, réseaux soci… | CAHIER_FINAL + RECETTE_61 | 🚫 | 04/12/2026 | — | — | — | Hors cahier : décision de Maxime du 04/12 (aucune action communautaire en place au lancement ; à reprendre après). |
| D09 | Notifications : pings de rôle de jeu en opt-in + centre de notifications dans l'app, jama… | CAHIER_FINAL + RECETTE_61 | 🟡 | 14/12/2026 | Recette Production | !!ZeyFro (organisateur) + Melah<3 (invitée) | Voir B01 et A39 pour les notifications. Observation distincte — lien « Rejoindre l’équipe [TEST] Projet Melah » ouvert. 14/12 : /role Deadlock ajouté puis retiré OK. | Adhésion non effectuée. Ping de rôle en opt-in non testé le 14/12 (pas de salon privé de test). |
| A18 | Pseudo insultant visible au classement (filtre de pseudos + signalement) | AUDIT_VISUEL_20261123 | 🚫 | 04/12/2026 | — | — | — | Hors cahier : décision de Maxime du 04/12 (pas de compte de test au pseudo bloqué ; masquage couvert par tests automatisés). |

## Où sont passées les lignes ✅ ?

Dans [docs/ETAT_VERT.md](ETAT_VERT.md), même format, avec leur preuve intégrale. Le compteur en tête
de ce fichier les compte : `npm run etat:compteur` lit ETAT.md **et** ETAT_VERT.md.

## Code terminé le 02/12/2026 — recette restante

Le 02/12, seule S09 est passée à ✅ sur la garde automatisée consignée dans [ETAT_VERT.md](ETAT_VERT.md).
A07 attend encore un constat Production avec un compte membre ; S10 attend la preuve réelle demandée par
[SECURITE.md § S10](SECURITE.md) : suppression d'un compte de test puis contrôle SQL en lecture seule.

| ID | Code livré | PR | Ce qu'il reste à constater |
| --- | --- | --- | --- |
| C003 | File de projet/équipe/Soutien : un seul SEND par créneau, ré-armé (`rearm`), au lieu d'une ligne par fenêtre de 10 min | #763 | Relevé Neon : plus d'accumulation de SEND sur un même `targetSlot` de synchronisation |
| C003 / B01 | La carte publique de #🎮・soirées est enfilée aux trois transitions `VOTING → SCHEDULED` (clôture, tirage, choix de l'organisateur), pas seulement à la création | #765 | Soirée publique « Prévue » sans jeu → jeu retenu → carte visible une seule fois dans #soirées |
| C085 | `neutralizeEveryoneText` réellement appliqué à l'envoi, et `createForumPost` repasse par `toDiscordAllowedMentions` (plus de `allowed_mentions` brut) | #763 | Aucun `@everyone` affiché ni pingué dans une annonce ou un MP |
| C078 | Vérifié par lecture et verrouillé par un test : ✅ et ❌ viennent du même `voteButtons`, sans condition sur un jeu imposé | #763 | Vote réel sur une preuve sans jeu exigé : les deux boutons sont présents |
| A18 | Classement de saison `/tower`, `/tower/palmares` et récapitulatif hebdomadaire masquent les pseudos via `publicPlayerName` | #764 | Un pseudo bloqué s'affiche « Joueur masqué » sur ces trois surfaces |
| A14 | `/aide` indique que `/tower` se joue dans ⚡・épreuves, au lieu d'annoncer commandes-bot pour tout | #763 | Lecture de `/aide` dans Discord |
| A16 | La grille de badges traduit elle-même via `badgeLabel` (« Community leader » → « Pilier de la communauté ») | #763 | 03/12 (ZeyFro + Melah) : badges encore en anglais : First Blood, GOAT, Challenger, High Roller, All In, Star ; « Hall of Fame » sur /tower/palmares (grades Ranker/High Ranker conservés, thème voulu) — BUG transmis. Grille « Mes badges » et badges d'un pote |
