# État d'avancement : seule source de vérité

> Mis à jour le 23/12/2026. **Ce fichier remplace tout autre relevé d'avancement.** Les statuts de [CAHIER_FINAL.md](CAHIER_FINAL.md) décrivent les exigences ; ici, une ligne = un élément, son statut réel et sa preuve.

<!-- Ne pas modifier la ligne ci-dessous à la main : `npm run etat:compteur` la recalcule, et le test `src/lib/etat-compteur.test.ts` échoue si elle est fausse. -->
**Compteurs : ✅ 186 / 195 (hors 🚫 14) · 🟡 6 · ❌ 1 · ⬜ 2**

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

## Note de session 23/12/2026 (fusions écrans V5.2, cartes, boosters, missions)

- Source : faits vérifiés le 23/12/2026 par `gh api` REST (PR, commits, statuts, check-runs, run « Migrations Production »). Issue #679 relue : aucun BLOC ETAT postérieur au 14/12/2026 21:29 UTC (dernier commentaire, sur C059, C078, C029) ; rien pour ces écrans.
- Fusions : #1006 (contient #995 à #1005 et #1007) fusionnée le 23/12 à 08:32 UTC, commit bbd1a2f4, tête 12ecf9ae, CI verte. #1003, #1004 et #1005 sont fermées sans fusion, mais leurs têtes sont contenues dans main. #1002 fusionnée à 08:23 UTC : migration `20261222150000_profile_name_font`, run « Migrations Production » vert sur 16425901. #1011 fusionnée à 09:14 UTC (commit 67a2788d), CI verte sur 091b896d, statut Vercel success sur 67a2788d.
- Hors écrans, relevés pour mémoire : #1010 (es-toolkit 1.54.0) fusionnée à 08:13 UTC ; #1008 (hébergement) fusionnée à 08:43 UTC.
- Lignes A41 à A47 : « non fusionnée » remplacé par « fusionnée le 23/12 ». A41 complétée par l'aura exclusive de l'album complet (#1011). Aucune ligne ne devient ✅ : aucun parcours n'a été observé en Production ni sur un vrai téléphone. Valeurs de TCG_ENABLED, TCG_USAGES_ENABLED et MISSIONS_ENABLED en Production non relevées : rien n'est affirmé.
- Constats ajoutés : A48 (❌, bannière de /profil à 390 px, sur main e04d688c, date et capture non fournies) ; A49 (⬜, /profil/defis, lu dans le code, non reproduit).
- Compteur recalculé par `npm run etat:compteur`. docs/ETAT_VERT.md non modifié.

## Note de session 23/12/2026

- Serveur maison préparé (machine virtuelle, Docker, sauvegardes, alertes) : détail dans [HEBERGEMENT_SERVEUR_MAISON.md](HEBERGEMENT_SERVEUR_MAISON.md). Hors cahier, aucune ligne ni compteur modifiés.
- Code : `DATABASE_DRIVER=native` et repli sur `AUTH_URL` hors Vercel. Aucun changement sur Vercel. Pas encore essayé contre le PostgreSQL du serveur.
- Constat : la tâche `lint` de la CI échoue sur `npm audit` (avis élevé `es-toolkit` < 1.53.1, dépendance indirecte), donc `verify` aussi. Corrigé dans la PR #1008 (`es-toolkit` 1.52.0 → 1.54.0, fichier de verrouillage seul).
- Constat : la PR #1008 recoupe les PR #968 (PostgreSQL via `PrismaPg`, variable `GAMENIGHT_DB_DRIVER`) et #970 (origine hors Vercel), en Draft et en retard sur `main`. Une seule voie à retenir avant fusion.
- Constat : sur `main`, le run `assign-daily-challenges` du 22/12 à 21 h 17 UTC est en échec. Cause non examinée.

## Note de session 18/12/2026

- Source : relevé du principal du 18/12 (test D09, constat C083). L’issue #679 ne contient pas de « BLOC ETAT » postérieur au 30/11/2026 (67 commentaires, dernier consulté le 30/11 22:07 UTC).
- ✅ : D09 et C083, déplacées dans ETAT_VERT.md avec leur preuve. Pas de section dédiée dans PROCEDURES_PREUVES.md pour ces deux lignes : preuve = relevé du principal.
- Session 18/12 (message du principal, puis correction du coordinateur) : C078, C029, C059 et C079 passent ✅ et sont déplacées dans ETAT_VERT.md avec leur preuve. Pour C029, C059 et C079, la décision du propriétaire prime sur les captures exigées par PROCEDURES_PREUVES.md : ces captures et la validation Steam réelle (C079) ne sont pas constatées, et la preuve le dit. Les BLOC ETAT datés du 18/12 ne sont pas dans l'issue #679 (dernier commentaire du 14/12, qui demande un BLOC ETAT C059, C078, C029).
- Note du 14/12 supprimée : elle disait que C008, C020, C125, A16 et S07 restaient 🟡 et non appliquées. Vérifié le 18/12 : ces cinq lignes sont ✅ dans ETAT_VERT.md et comptées par `npm run etat:compteur`.

## Hors cahier : après le serveur maison (🚫)
VIP payant (C103), IA du bot (C096, C097, C098), bot permanent : détection d'activité Discord et du vocal (C101), bannière du serveur Discord (C108, C111, C112 — décision Maxime du 01/12 : dépendante des boosts du serveur, à reprendre si le niveau 2 est atteint). Reste DANS le cahier : traduction (C095). Import automatique des rangs (C102) retiré le 04/12 (décision de Maxime). Boosters Nitro : +10 % d'XP en plus du cosmétique (le futur VIP devra rester au-dessus).

## Tableau (lignes non ✅)

| ID | Élément | Source | Statut | Date (Paris) | Agent | Compte | Preuve | Reste |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| C080 | Soirées publique / candidature / privée, liste d'attente, espace temporaire [#480] | CAHIER_FINAL + RECETTE_61 | 🚫 | 14/12/2026 | Maxime | — | — | Décision de Maxime du 14/12 : retiré, hors cahier (après le serveur maison). Contexte conservé (05/12) : création privée, invitation, vote, clôture, places à 2 et annulation réalisées ; liste d’attente non testée. |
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
| A18 | Pseudo insultant visible au classement (filtre de pseudos + signalement) | AUDIT_VISUEL_20261123 | 🚫 | 04/12/2026 | — | — | — | Hors cahier : décision de Maxime du 04/12 (pas de compte de test au pseudo bloqué ; masquage couvert par tests automatisés). |
| A41 | Récompense d'un album de jeu à 100 % : badge et titre, une seule fois | PR_20261222 | 🟡 | 23/12/2026 | Principal | — | PR #996 fusionnée le 23/12 à 08:32 UTC (contenue dans #1006, tête 3bababbe). Aura exclusive de l'album complet : PR #1011 fusionnée le 23/12 à 09:14 UTC (commit 67a2788d), CI verte sur 091b896d, statut Vercel success sur 67a2788d. Pas de constat Production. | Constat Production du badge et du titre attribués une seule fois, et de l'aura exclusive. Rien n'est observé à ce jour. |
| A42 | Page /missions : coffres du jour et de la semaine | PR_20261222 | 🟡 | 23/12/2026 | Principal | — | PR #998 fusionnée le 23/12 à 08:32 UTC (contenue dans #1006, tête 775a76ee). Pas de constat Production. | Constat Production de /missions ; valeur de MISSIONS_ENABLED en Production non relevée. |
| A43 | Page /cartes, boosters (packs de cartes) et ouverture animée | PR_20261222 | 🟡 | 23/12/2026 | Principal | — | PR #1003 fermée sans fusion ; sa tête f1385b76 est contenue dans main (livrée via #1006, fusionnée le 23/12 à 08:32 UTC). Pas de constat Production. | Constat Production de /cartes et de l'ouverture ; valeurs de TCG_ENABLED et TCG_USAGES_ENABLED en Production non relevées. Boosters Discord (C089, D15) : autre sujet, non concerné. |
| A44 | Album par jeu (contient #996) | PR_20261222 | 🟡 | 23/12/2026 | Principal | — | PR #1004 fermée sans fusion ; sa tête f5eb1631 est contenue dans main (livrée via #1006). Pas de constat Production. | Constat Production de l'album par jeu. |
| A45 | Atelier (recycler, fabriquer), boost d'XP, avatar, vitrine | PR_20261222 | 🟡 | 23/12/2026 | Principal | — | PR #1005 fermée sans fusion ; sa tête 7cc29ade est contenue dans main (livrée via #1006). Pas de constat Production. | Constat Production de l'atelier, du boost et de l'avatar. Composant CardShowcase : pas encore posé sur un profil (relevé du 22/12, à revérifier). |
| A46 | Parcours complet Playwright (cartes, boosters, missions, atelier) | PR_20261222 | 🟡 | 23/12/2026 | Principal | 45/45 en local ; 40/40 en CI | PR #1006 fusionnée le 23/12 à 08:32 UTC (commit bbd1a2f4, tête 12ecf9ae, CI verte). Local : 45 sur 45. Recette CI : 40 sur 40. Test automatisé, pas un constat Production. | Parcours observé en Production non fait. |
| A47 | Compatibilité et accessibilité des écrans cartes, boosters et missions : Safari, Firefox, lecteur d'écran, vrais téléphones, vraies images de cartes | PR_20261222 | ⬜ | 23/12/2026 | Principal | — | Non vérifié à ce jour : Safari, Firefox, vrai lecteur d'écran, vrais téléphones, vraies images de cartes. Aucune preuve. | Contrôle réel de chacun de ces points. |
| A48 | /profil à 390 px : la bannière (.gn-profile-cover, overflow-hidden) coupe le bouton « Ma config PC » (22 px) et les boutons du haut | CONSTAT_20261223 | ❌ | 23/12/2026 | Principal | — | Constaté sur main e04d688c, avec ou sans aura (rapporté par le principal). Date du relevé, compte et capture non fournis. | Corriger la bannière ; nouvelle capture datée à 390 px après correctif. |
| A49 | /profil/defis : lien gn-touch-target sans relative, même faiblesse que ProfilTabs | CONSTAT_20261223 | ⬜ | 23/12/2026 | Principal | — | Lu dans le code ; non reproduit dans un navigateur. Aucune preuve. | Reproduire à 390 px ; corriger si le bouton est coupé ; capture datée. |

## Note de session 22/12/2026 (écrans cartes, boosters, missions)

- Source : faits vérifiés par le principal le 22/12/2026. Issue #679 relue : aucun BLOC ETAT pour ces écrans (dernier commentaire du 14/12/2026 21:29 UTC, sur C059, C078, C029).
- Six lignes A41 à A46 ajoutées, une par PR (#996, #998, #1003, #1004, #1005, #1006) ; une ligne A47 ⬜ pour ce qui n'est pas vérifié. Identifiants en A41 à A47 : le compteur n'accepte que lettre + 2 ou 3 chiffres ; les numéros de PR sont dans les colonnes Élément et Preuve. Aucune ligne existante modifiée, aucun doublon : les boosters Discord (C089, D15, ✅) sont un autre sujet.
- Aucune ligne ✅ : les six PR sont ouvertes, en Draft, non fusionnées, non observées en production.
- Ordre de fusion (base de chaque PR = la précédente) : #996, #998, #1003, #1004, #1005, #1006.
- Interrupteurs TCG_ENABLED, TCG_USAGES_ENABLED, MISSIONS_ENABLED : valeurs en Production non relevées, rien n'est affirmé.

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
