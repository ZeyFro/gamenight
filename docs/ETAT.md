# État d'avancement : seule source de vérité

> Mis à jour le 28/12/2026. **Ce fichier remplace tout autre relevé d'avancement.** Les statuts de [CAHIER_FINAL.md](CAHIER_FINAL.md) décrivent les exigences ; ici, une ligne = un élément, son statut réel et sa preuve.

<!-- Ne pas modifier la ligne ci-dessous à la main : `npm run etat:compteur` la recalcule, et le test `src/lib/etat-compteur.test.ts` échoue si elle est fausse. -->
**Compteurs : ✅ 186 / 217 (hors 🚫 13) · 🟡 23 · ❌ 4 · ⬜ 4**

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

## Note de session 28/12/2026 (R12, R03, R06, R08 et petits défauts)

- Source : `gh api` REST sur les PR #1274, #1277, #1282, #1291, #1299, #1300, #1301, #1302, #1304, #1305, #1307, #1308, #1309, #1310 (état, date de fusion, commit, description lue). Issue #679 relue : 67 commentaires ; le dernier, du 14/12/2026 21:29:51 UTC, demande un BLOC ETAT pour C059, C078 et C029 ; aucun BLOC ETAT postérieur, rien pour le 28/12.
- Fusions : #1282, #1274, #1277 et #1291 dans le commit `b6633d1a` (27/12 à 23:30:15 UTC). #1299, #1300, #1301 et #1302 dans `bde963ed` (28/12 à 11:08:31 UTC). #1305 dans `cdc9476b` (14:58:09 UTC). #1304 dans `649e6589` (15:49:47 UTC), reprise par #1306 (fusion de lot, même contenu). #1307 dans `dd24425b` (15:53:36 UTC). #1308 dans `50fd113e` (15:53:48 UTC). #1309 dans `89aeb419` (16:50:50 UTC). #1311 (aperçu des rôles en attente, hors liste) dans `05091113` (17:05:37 UTC).
- #1310 (trois missions du jour, R08) fusionnée le 28/12 à 17:19:22 UTC (commit 6c01e428), après le relevé initial de cette note ; ligne A67 en 🟡, toujours sans constat Production.
- Migration : `20261228100000_discord_play` (#1304, additive) : run « Migrations Production » 52329976221, success sur 649e6589 (15:49:48 UTC). Aucune fumée en production faite.
- C101 (bot gateway) et Q8 (temps vocal) : rouvertes le 28/12 par Maxime, 🟡. #1304 livre le code de R12 et R03 derrière des interrupteurs éteints (`DISCORD_PLAY_ENABLED`, `DISCORD_PRESENCE_ENABLED`, `DISCORD_VOICE_PARTY_ENABLED`) ; aucune connexion réelle à Discord, aucun message réel. Non détectables, dit par le demandeur : jeux joués sur Switch, sur mobile et statut invisible.
- Interrupteurs : aucun allumé. `.env.example` non modifié par #1304 (lignes à ajouter notées dans la PR, à faire dans une PR séparée).
- Constats ajoutés non corrigés : A68 (bilan 2026 qui peut sous-compter les soirées purgées sans résultats), A69 (course sur l'upsert de `src/lib/discord-role-created.ts`, test instable, contrainte unique guildId + nameKey), A70 (coupures Steam sans aucune trace, indétectables ; #1309 ne les traite pas).
- Hors cahier, sans ligne : #1274 (tests de rétention indépendants de l'ordre, test seulement) ; #1306 (lot de fusion) ; CI : limite de mémoire de `tsc --noEmit` portée à 6144 Mo (#1304, dit par la PR, non essayé sur Vercel pour `next build`).
- Aucune ligne ✅ : rien n'a été observé en Production ni sur Discord, Steam ou un téléphone réel.
- Compteur recalculé par `npm run etat:compteur`. docs/ETAT_VERT.md non modifié.

## Note de session 23/12/2026 (mise à jour de #1014 : fusions du 23/12)

- Source : `gh api` REST sur chacune des 16 PR (merged_at, merge_commit_sha, titre, tête), contenu des PR lu pour le rattachement. Issue #679 relue par REST : 3 commentaires contiennent « BLOC ETAT », le dernier le 14/12/2026 21:29:51 UTC ; aucun postérieur.
- Rattachement : #1015 à A44 (Album V6) ; #1016 à A45 (Atelier V6) ; #1029 à A47 (images réelles, rendu non vérifié) ; #1017 à A50 (auras) ; #1018 à A51 (cadre V6) ; #1026 à A52 (accueil V6) ; #1024 à A53 (profil V6) ; #1025 à A54 (boutique V6) ; #1022 et #1023 à A55 (pass de saison) ; #1027 à A56 (boîte à idées) ; #1012 et #1013 à A57 (mode hors Vercel) ; V01 « Les nouveautés » : ligne A58 créée (aucune ligne n'existait).
- Hors cahier, aucune ligne : #1020 (Next.js 16.5.3, mise à jour de sécurité), #1021 (test de l'équipe, fenêtre de 60 invitations), #1028 (documentation des variables dans .env.example et ALLUMAGES.md).
- Migrations : #1022 (`20261223120000_season_pass`) : run « Migrations Production » 51355999268, success sur 4356d5d0. #1027 (`20261223130000_idea_box`) : run 51368168257, success sur c96262cc. Aucune fumée en production faite.
- Aucune ligne ✅ : aucun écran V6, pass ou boîte observé en Production. Valeurs en Production non relevées de V6_ENABLED, NEW_DESIGN_ENABLED, SEASON_PASS_ENABLED, IDEA_BOX_ENABLED, GAMENIGHT_RUNTIME_MODE et GAMENIGHT_MIGRATION_GATE : rien n'est affirmé.
- Identifiants : le compteur n'accepte que lettre C, D, A ou S suivie de 2 ou 3 chiffres. Les identifiants du cahier (H, T, V) ne sont donc pas comptés ; S01 est déjà pris par la sécurité. D'où les lignes A50 à A58.
- Non fusionnées, donc absentes de cette note : #1014 (cette PR), #1019, #1030, #1031.
- Compteur recalculé par `npm run etat:compteur`. docs/ETAT_VERT.md non modifié.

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
| C101 | Bot gateway permanent (activité Discord, temps en vocal, « 3 membres jouent à X ») | CAHIER_FINAL | 🟡 | 28/12/2026 | Claude | — | Code R12 + R03 livré par #1304 (fusionnée le 28/12 à 15:49:47 UTC, commit 649e6589, reprise par #1306) ; étude #1301 fusionnée le 28/12 à 11:08:31 UTC ; interrupteurs éteints, aucune connexion réelle à Discord | Rouvert par Maxime le 28/12 (jeux et vocaux Discord, R12 et R03). Reste : relire la politique développeur Discord, allumer, voir sur le vrai Discord. Non détectable : jeu joué sur Switch, sur mobile, statut invisible |
| C102 | Rangs importés via API officielles (Riot, Hypixel) | CAHIER_FINAL | 🚫 | 04/12/2026 | — | — | — | Hors cahier : décision de Maxime du 04/12 (pas d’agrégateur gratuit couvrant tous les jeux, clés Riot/Hypixel soumises à validation) ; code et interrupteur conservés, non utilisés au lancement. |
| D3-EQUIPE | XP d'équipe propre (progression collective indépendante, décision D3 du 16/11, docs/DECISIONS_BOOSTER_20261116.md) | DECISIONS_BOOSTER_20261116 | 🚫 | 04/12/2026 | Maxime | — | Décision de Maxime du 04/12 : retiré, Maxime garde la somme des XP des membres (XP individuelle et étages inchangés, aucun modèle d'XP collectif d'équipe à créer) | — |
| Q8 | Suivi du temps vocal (4 migrations vocales, VOICE_PRESENCE_ENABLED, lot H) | REPONSES_MAXIME | 🟡 | 28/12/2026 | Maxime | — | Parties vocales (R03) livrées par #1304 (fusionnée le 28/12 à 15:49:47 UTC, commit 649e6589), derrière DISCORD_VOICE_PARTY_ENABLED éteint ; migration `20261228100000_discord_play` : run 52329976221 success | Rouvert par Maxime le 28/12, avec C101 (parties vocales, R03). Reste : allumer et voir sur le vrai Discord |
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
| A44 | Album par jeu (contient #996) | PR_20261222 | 🟡 | 23/12/2026 | Principal | — | PR #1004 fermée sans fusion ; sa tête f5eb1631 est contenue dans main (livrée via #1006). Pas de constat Production. Écran Album V6 : PR #1015 fusionnée le 23/12 à 11:12:47 UTC (commit d57d4980), derrière V6_ENABLED et NEW_DESIGN_ENABLED, éteints par défaut ; aucun constat Production. | Constat Production de l'album par jeu, puis de l'écran Album V6 (V6_ENABLED et NEW_DESIGN_ENABLED allumés). |
| A45 | Atelier (recycler, fabriquer), boost d'XP, avatar, vitrine | PR_20261222 | 🟡 | 23/12/2026 | Principal | — | PR #1005 fermée sans fusion ; sa tête 7cc29ade est contenue dans main (livrée via #1006). Pas de constat Production. Écran Atelier V6 : PR #1016 fusionnée le 23/12 à 11:23:37 UTC (commit 2091bf85), derrière V6_ENABLED et NEW_DESIGN_ENABLED, éteints par défaut ; aucun constat Production. | Constat Production de l'atelier, du boost et de l'avatar, et de l'écran Atelier V6. Composant CardShowcase : pas encore posé sur un profil (relevé du 22/12, à revérifier). |
| A46 | Parcours complet Playwright (cartes, boosters, missions, atelier) | PR_20261222 | 🟡 | 23/12/2026 | Principal | 45/45 en local ; 40/40 en CI | PR #1006 fusionnée le 23/12 à 08:32 UTC (commit bbd1a2f4, tête 12ecf9ae, CI verte). Local : 45 sur 45. Recette CI : 40 sur 40. Test automatisé, pas un constat Production. | Parcours observé en Production non fait. |
| A47 | Compatibilité et accessibilité des écrans cartes, boosters et missions : Safari, Firefox, lecteur d'écran, vrais téléphones, vraies images de cartes | PR_20261222 | ⬜ | 23/12/2026 | Principal | — | Non vérifié à ce jour : Safari, Firefox, vrai lecteur d'écran, vrais téléphones, vraies images de cartes. Aucune preuve. PR #1029 fusionnée le 23/12 à 14:14:32 UTC (commit 87925e2b) : les 30 cartes Minecraft en images WebP, affichées telles qu'imprimées. Leur rendu dans un navigateur n'est pas vérifié (dit par la PR). | Contrôle réel de chacun de ces points, y compris le rendu des 30 cartes Minecraft. |
| A48 | /profil à 390 px : la bannière (.gn-profile-cover, overflow-hidden) coupe le bouton « Ma config PC » (22 px) et les boutons du haut | CONSTAT_20261223 | ❌ | 23/12/2026 | Principal | — | Constaté sur main e04d688c, avec ou sans aura (rapporté par le principal). Date du relevé, compte et capture non fournis. | Corriger la bannière ; nouvelle capture datée à 390 px après correctif. |
| A49 | /profil/defis : lien gn-touch-target sans relative, même faiblesse que ProfilTabs | CONSTAT_20261223 | ⬜ | 23/12/2026 | Principal | — | Lu dans le code ; non reproduit dans un navigateur. Aucune preuve. | Reproduire à 390 px ; corriger si le bouton est coupé ; capture datée. |
| A50 | Cinq auras impossibles à obtenir, avec une condition : Lucioles (20 étages), Orage (1 tournoi remporté), Ascension (1 saison Tower terminée), Éclipse (3 saisons Tower terminées), Singularité (rang Grande Famille) | PR_20261223 | 🟡 | 23/12/2026 | Agent etat | — | PR #1017 fusionnée le 23/12 à 11:35:19 UTC (commit 228d35d9). Conditions codées ; jamais vendues. Pas de constat Production. | Constat Production : une aura obtenue sur une condition réelle, et la page de personnalisation. |
| A51 | Cadre GameNight V6 (V6Frame, V6Shell : en-tête, barre latérale, barre du téléphone) pour les membres connectés | PR_20261223 | 🟡 | 23/12/2026 | Agent etat | — | PR #1018 fusionnée le 23/12 à 11:51:46 UTC (commit c34dff7a). Derrière V6_ENABLED (valeur exactement true) et NEW_DESIGN_ENABLED, éteints par défaut. Balisage comparé à main à 1440 et 390 px (dit par l'auteur de la PR). Pas de constat Production. | Constat Production avec les deux interrupteurs allumés ; aucun allumage fait. |
| A52 | Accueil V6 : prochaine soirée, disponibles ce soir, ma carte, boosters et missions en lecture | PR_20261223 | 🟡 | 23/12/2026 | Agent etat | — | PR #1026 fusionnée le 23/12 à 15:41:15 UTC (commit cd9d8640). Derrière V6_ENABLED, éteint : / garde HomeV5 ou l'accueil actuel. Pas de constat Production. | Constat Production de l'accueil V6 avec V6_ENABLED allumé. |
| A53 | Profil V6 avec les six badges de grade (/profil) | PR_20261223 | 🟡 | 23/12/2026 | Agent etat | — | PR #1024 fusionnée le 23/12 à 16:15:47 UTC (commit 01b96e9d), après #1026 et #1025 comme annoncé. Derrière V6_ENABLED, éteint. La PR annonce ensuite le retrait de V6ProfileFrame : non vérifié. Pas de constat Production. | Constat Production du profil V6 ; vérifier le retrait annoncé. |
| A54 | Boutique V6 avec personnalisation (/profil/boutique) | PR_20261223 | 🟡 | 23/12/2026 | Agent etat | — | PR #1025 fusionnée le 23/12 à 15:57:43 UTC (commit b700af65). Derrière V6_ENABLED, éteint. Essayer n'écrit rien ; achat avec confirmation, par les actions serveur existantes. Pas de constat Production. | Constat Production de la boutique V6 : essayage et achat réels non faits. |
| A55 | Pass de saison gratuit (cahier S01 ; l'identifiant S01 est déjà pris par la sécurité, d'où A55) : règles, modèle, lecture, récupération, fin de saison | PR_20261223 | 🟡 | 23/12/2026 | Agent etat | — | PR #1022 (règles et modèle, migration 20261223120000_season_pass, additive) fusionnée le 23/12 à 14:27:29 UTC (commit 4356d5d0) ; run « Migrations Production » 51355999268 : success sur 4356d5d0 (14:27:32 à 14:28:47 UTC). PR #1023 (lecture, récupération, fin de saison) fusionnée le 23/12 à 15:09:06 UTC (commit da2f60d5). SEASON_PASS_ENABLED éteint, aucun écran : rien ne l'appelle encore. | Écran du pass (maquette attendue), puis allumage et constat Production. |
| A56 | Boîte à idées (cahier V02), sans écran : proposer, soutenir, trier | PR_20261223 | 🟡 | 23/12/2026 | Agent etat | — | PR #1027 (migration 20261223130000_idea_box, additive) fusionnée le 23/12 à 15:24:28 UTC (commit c96262cc) ; run « Migrations Production » 51368168257 : success sur c96262cc (15:24:31 à 15:25:23 UTC). IDEA_BOX_ENABLED éteint, rien ne l'appelle encore. | Écran de la boîte (maquette attendue), allumage et constat Production. |
| A57 | Mode d'exécution hors Vercel (PR intitulées H04) : GAMENIGHT_RUNTIME_MODE bloque les écritures Discord et les crons en mode isolé ; GAMENIGHT_MIGRATION_GATE=strict refuse une version dont une migration manque | PR_20261223 | ⬜ | 23/12/2026 | Agent etat | — | PR #1012 fusionnée le 23/12 à 10:48:12 UTC (commit b36145b3) et PR #1013 fusionnée le 23/12 à 10:59:51 UTC (commit 0493d6af). Hors Vercel seulement ; Vercel inchangé ; variable absente = comportement d'avant. Non essayé contre le PostgreSQL du serveur maison (note du 23/12). | Essai sur le serveur maison : mode isolé sans écriture Discord, contrôle de migration. Aucune preuve à ce jour. |
| A58 | Les nouveautés (cahier V01) : fenêtre datée après chaque mise à jour, fonctions en cartes, rouverte depuis l'app | CAHIER_REATSU_TCG | ⬜ | 23/12/2026 | Agent etat | — | Aucune fenêtre V01 sur main à ce jour. Le bloc « Nouveautés publiques » existant n'est pas la fenêtre V01. Aucune PR V01 fusionnée. | En cours : code à venir (interrupteur éteint), puis constat Production. L'annonce Discord fera l'objet d'une autre PR. |
| A59 | Steam : l'XP et le plafond du jour sont crédités dans chaque communauté active du joueur (#1282) | PR_20261228 | 🟡 | 28/12/2026 | Claude | — | PR #1282 fusionnée le 27/12 à 23:30:15 UTC (commit b6633d1a). 7 cas d'intégration, en échec sans le correctif (dit par la PR). Steam simulée en test, aucun essai réel. | Constat Production : un membre de deux serveurs crédité dans chacun, essai d'une minute décrit par la PR. Rien de rétroactif. |
| A60 | Cartes Rare et Légendaire : le reflet reste dans le dessin de la carte (#1277) | PR_20261228 | 🟡 | 28/12/2026 | Claude | — | PR #1277 contenue dans le commit b6633d1a (fusion du 27/12 à 23:30:15 UTC). Test de garde 17/17 ; mesure de pixels hors dessin dans Chromium (dit par la PR). Pas de constat Production. | Constat réel sur un navigateur ou un téléphone, avec une vraie carte Rare et une Légendaire (A47 reste ⬜). |
| A61 | Acte « Le Sommet » allégé automatiquement sur appareil lent (#1291) | PR_20261228 | 🟡 | 28/12/2026 | Claude | — | PR #1291 contenue dans le commit b6633d1a (fusion du 27/12 à 23:30:15 UTC). Aucun interrupteur. Seuil de détection dans docs/SOMMET_ALLEGE.md. Aucune preuve sur un appareil réel dans ce relevé. | Essai sur un téléphone lent réel, et contrôle que l'appareil rapide reste inchangé. |
| A62 | Passage du dépôt en privé : étude (#1299) | PR_20261228 | 🟡 | 28/12/2026 | Claude | — | PR #1299 fusionnée le 28/12 à 11:08:31 UTC (commit bde963ed). Document seulement (docs/DEPOT_PRIVE.md). Rien essayé sur un dépôt privé ; réglages du dépôt et du compte Vercel non lus. | Décision de Maxime (GitHub Pro) et bascule ; contrôle des règles, secrets et environnements après bascule. |
| A63 | Mise à jour du serveur maison : deploy/maj/maj.sh avec retour automatique et bouton Telegram (#1300) | PR_20261228 | 🟡 | 28/12/2026 | Claude | — | PR #1300 fusionnée le 28/12 à 11:08:31 UTC (commit bde963ed). Tests à doubles src/lib/deploy-maj.test.ts (dit par la PR). Non essayé : Docker réel, systemd, Telegram réel, clé de déploiement, copie vers Neon. | Installer sur la VM, puis essayer une mise à jour, un échec et le bouton en réel. |
| A64 | /apparence (couleur du pack), /pass (message de récupération), /tower famille, « Participations » (#1302) | PR_20261228 | 🟡 | 28/12/2026 | Claude | — | PR #1302 fusionnée le 28/12 à 11:08:31 UTC (commit bde963ed). Sans migration ni interrupteur. Pas de constat Production. Limite dite par la PR : qui a choisi un pack avant le correctif doit rechoisir sa couleur. | Constat Production des quatre corrections. |
| A65 | Petits défauts vus en production : bouton « Découvrir GameNight », quiz, /potes, onglets (#1305) | PR_20261228 | 🟡 | 28/12/2026 | Claude | — | PR #1305 fusionnée le 28/12 à 14:58:09 UTC (commit cdc9476b). Build local à 390 px, Chromium, base jetable (dit par la PR). Pas de constat Production. | Constat Production à 390 px. Le bouton « Découvrir » est désormais en bas de page : il faut défiler pour le voir (dit par la PR). |
| A66 | Partage d'activité Steam actif par défaut, coupé en un clic (R06) (#1307, #1309) | PR_20261228 | 🟡 | 28/12/2026 | Claude | — | PR #1307 fusionnée le 28/12 à 15:53:36 UTC (commit dd24425b), corrigée par #1309 fusionnée le 28/12 à 16:50:50 UTC (commit 89aeb419) : anciennes coupures non rallumées, onglet caché. Dépend de STEAM_SHARE_PROMPT_ENABLED et STEAM_API_KEY. Base légale « intérêt légitime » à valider par Maxime. Pas de constat Production. | Constat Production : fenêtre « Ton activité Steam est partagée » vue une fois, « Ne pas partager » en un clic ; validation de la base légale par Maxime. |
| A67 | Missions du jour (R08) : « Finir 1 quiz du jour » (#1308, fusionnée) et trois missions même sans les cartes (#1310, ouverte) | PR_20261228 | 🟡 | 28/12/2026 | Claude | — | PR #1308 fusionnée le 28/12 à 15:53:48 UTC (commit 50fd113e). PR #1310 fusionnée le 28/12 à 17:19:22 UTC (commit 6c01e428). Recette navigateur décrite par #1310, non relue ici. Pas de constat Production. | Constat Production des trois missions ; « proposer un jeu » revient au jour, en réserve (à valider par Maxime, dit par la PR). |
| A68 | Bilan 2026 : peut sous-compter les soirées purgées sans résultats | CONSTAT_20261228 | ❌ | 28/12/2026 | Coordinateur | — | Signalé le 28/12 par le coordinateur. Non corrigé, aucune PR. | Corriger le bilan pour compter les soirées purgées sans résultats ; test à écrire. |
| A69 | Course sur l'upsert de src/lib/discord-role-created.ts (contrainte unique guildId + nameKey) : test instable | CONSTAT_20261228 | ❌ | 28/12/2026 | Coordinateur | — | Signalé le 28/12 par le coordinateur. Non corrigé, aucune PR. Le test est instable. | Corriger l'upsert et rendre le test stable. |
| A70 | Coupures Steam sans aucune trace : indétectables (#1309) | CONSTAT_20261228 | ❌ | 28/12/2026 | Coordinateur | — | #1309 traite les anciennes coupures, pas les nouvelles : aucune trace ne les distingue. Non corrigé. | Décision de Maxime : garder une trace (nouvelle migration additive) ou noter la limite comme non détectable. |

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

## Cahier REATSU + TCG, soirée du 28/12/2026 (Claude, compte ZeyFro)
Lignes du cahier vérifiées ; elles ne comptent pas dans le compteur ci-dessus. Décision de Maxime du 28/12 : un essai complet avec de faux joueurs (dossier `recette/`) suffit pour les lignes qui demanderaient des heures ou des jours de vrai jeu.
- ✅ E05, R01, R02, R05, R06 : `recette/parcours/steam.mjs`, 8 étapes sur 8.
- ✅ R08 (3 missions par jour, même sans les cartes) et S02 (deux familles en lice) : `recette/parcours/scenarios/07-cahier.mjs` ; clôture de la guerre, missions et boutique du lendemain : `temps.mjs`, 10 étapes sur 10.
- ✅ R10 et R11 : `/assistant`, `/famille moi` et `/tower famille` répondent sur le vrai Discord (19 h 40).
- Partage Steam activé d'office par la tâche `steam-library-sync` (#1313) : 4 comptes allumés à 20 h 15 en production, les 2 refus respectés.
- Serveur maison : 22 minuteurs installés, muets jusqu'à la bascule (H02) ; `GAMENIGHT_PROCESSES=4` (#1314) pour H01.
- Familles de test retirées de The Tower.
- Images des membres gardées sur le serveur maison, sans jeton Vercel (#1316) : écriture, affichage et sauvegarde vérifiés sur le serveur à 22 h 28 ; aucune image à recopier (0 en production).
- Garde contre les rafales et les robots sur le serveur maison (#1317), réglages Cloudflare à poser à la bascule : [PROTECTION_ATTAQUES.md](PROTECTION_ATTAQUES.md).
- Reste : clés et bascule (H02, H03, H05, R03, R12), cartes (T01 à T08, T10, V03, S01, J01), annonce des nouveautés après la bascule (V01), validation des objets du profil (V05), puis J02 et L01.

## V05 · 29/12/2026 · validation visuelle partielle

- 🟡 Profil de ZeyFro en production. Maxime valide les 103 entrées montrées en captures, dont 26 auras, 25 styles de pseudo, 28 titres et 12 polices. Les 10 effets et 2 cadres supplémentaires ne comptent pas dans la cible de 84.
- Statut et salle des trophées visibles. L’onglet Vitrine et les accès directs manquent en production. Correctif à vérifier après déploiement. Restent notamment les vrais téléphones et les seuils de bannière. Aucune clôture.
