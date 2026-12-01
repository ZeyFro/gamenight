# État d'avancement : seule source de vérité

## Contrôle différé C050 — 01/12/2026, 07:27 Paris

- Contrôle exécuté à la reprise de 07:27, et non aux créneaux prévus de 00:15/00:30 : aucune observation rétroactive de ces créneaux n'est revendiquée.
- Neon Production `br-super-cell-b1ukvk08`, transaction READ ONLY : `SELECT "seasonName", count(*) FROM "TowerSeasonAward" GROUP BY "seasonName"` renvoie zéro ligne, donc aucune récompense S3 observée à cette heure. Le cahier indique zéro défi récompensé en S3 et un premier palmarès S1 : aucune panne déduite de cette absence.
- Vercel : `TOWER_CHALLENGES_ENABLED=true` et `TOWER_SEASON_AWARDS_ENABLED=true`, toutes deux Plain ; aucune variable modifiée. Recherche des journaux `notification-executor` sur les trente dernières minutes : aucun résultat. Les journaux de 00:15/00:30 sont hors rétention Hobby au moment du contrôle : le déclenchement de cette nuit n'est pas prouvé par ce relevé.
- C050 et C052 restent dans leur état canonique existant, fondé sur la décision du 30/11 et les tests de simulation. Ce contrôle ne les revalide pas et n'invente aucune récompense réelle.
- #658, #660 et #661 n'ont pas été refusionnées. Aucune récompense créée, aucune écriture Neon ou Discord, aucun secret affiché. La seule automatisation C050 est supprimée après ce relevé différé ; les autres routines sont conservées.
- Blocage de publication de ce relevé : la CI de la PR documentaire #735 échoue dans le job `lint`, étape `npm audit --omit=dev --audit-level=high`, sur `cross-spawn` (avis GHSA-ghv9-86vm-4v8m, sévérité critical selon npm). La PR ne modifie que ce document : aucune correction de dépendance ni suppression du contrôle de sécurité dans cette reprise C050, aucune fusion avec CI rouge. Résultat conservé dans le run `46590707090`.

> Mis à jour le 01/12/2026. **Ce fichier remplace tout autre relevé d'avancement.** Les statuts de [CAHIER_FINAL.md](CAHIER_FINAL.md) décrivent les exigences ; ici, une ligne = un élément, son statut réel et sa preuve.

<!-- Ne pas modifier la ligne ci-dessous à la main : `npm run etat:compteur` la recalcule, et le test `src/lib/etat-compteur.test.ts` échoue si elle est fausse. -->
**Compteurs : ✅ 117 / 182 (hors 🚫 5) · 🟡 37 · ❌ 6 · ⬜ 22**

**« 100 % » (décision de Maxime du 29/11)** = tous les éléments restants du cahier en ✅ (les lignes 🚫 sont « Hors cahier : après le serveur maison »).

## Recette du 01/12/2026

- Melah, à 390 px : /, /tower et /bibliotheque chargent en HTTP 200 sans débordement visible. /sessions/new affiche « Introuvable » et ne produit pas de 500. Sur main, il n’existe pas de page /sessions/new : le formulaire se trouve sur /sessions et la route dynamique interprète new comme un identifiant.
- À 07:54 Paris, Discord demandait une reconnexion pour ZeyFro. C005, C011, C056, C123 et A02 conservent leurs relevés précédents. C059/C078 : Melah n’a trouvé aucune preuve d’un autre compte à voter. C086/D01 : aucun nouvel écran de consentement observé. C108/C111/C112 : aucune nouvelle preuve de bannière.

## Session Claude Code A du 30/11
- Bloc 0 vérifié : #670, #659, #639, #649, #642, #646, #640, #650, #658, #660 et #661 déjà fusionnées ; #673 fermée et sa branche supprimée.
- Fusionnées le 30/11 : #680 (relevés), #674 (B01-B05, migration session_name appliquée en Production, déploiement OK), #681 (C008 : grade Irregular synchronisé depuis le rôle Discord par booster-sync), #682 (C089/D15, B07 +10 % d’XP, B06). #671 fermée. Reste ouverte : #672 (docs Codex, non traitée).
- **Reste à faire (arrêt propre du 30/11, limite hebdomadaire)** :
  1. B01 : carte publique unique et éditée dans #🎮・soirées pour les soirées PUBLIC (aujourd’hui seul le ping du rôle de jeu y est posté : un seul jeu, rôle de jeu, au moins un abonné).
  2. B02 : empêcher plusieurs SEND par targetSlot (idempotence + test) ; seule la 2e carte « Soirée validée » est supprimée.
  3. B09 (conditions du vocal privé à T-30 dans PROCEDURES_PREUVES.md), C083 (suppression d’un projet par son auteur, fil privé), B05 (script des fils orphelins cmx2a0kh, cmx29yr0, cmx29wxd, cmx24ifu, cmx0z0ll, cmwuswnq).
  4. Bloc 4 audit (A04, A07, A08, A13, A15, A16) : non commencé (A04 : accueil et /tower lisent déjà la même fonction ; « Été · 2026 » vient du palmarès / droit du champion).
  5. Bloc 6 : sécurité S01-S12, import des rangs C102, traduction C095 : non commencés.
  6. Bloc 5 : relevé Vercel partiel (100 variables visibles sur 138 via le connecteur ; CLI absente). TOWER_SEASON_AWARDS_ENABLED non vue.
  7. Bloc 7 : 30/11 après 22:36, résultat du vote « La partie sans HUD » (C059) ; 1/12 après 00:15, vérifier "TowerSeasonAward" S3 · 2026 (C050) — #658, #660, #661 ont été fusionnées AVANT les récompenses : signaler tout écart (vérification programmée le 1/12 à 00:20).
  8. C020 : passée ✅ sur consigne, mais dans le cahier C020 = bouton « Remplacer » jamais vu (voir C078) : à remettre en 🟡 si la règle 3 s’applique.
- **Testeur** : réenregistrer les commandes Discord (/admin/discord-commands, mode execute : option jeu de /tower-admin ajouter, texte de /boost) ; puis C089/D15 (Melah voit badge, halo, cadre de ZeyFro ; ZeyFro sur /soutiens), C008 (Melah : « Rang : Irregular » sur /tower/palmares après booster-sync ; option : TOWER_IRREGULAR_DISCORD_ROLE_ID sur Vercel), B01-B05 (procédure dans les lignes B01-B05), commandes B06/C079 dans C078/C079.
- Bloc 1 : relevés du testeur navigateur des 29-30/11 (ZeyFro = admin et booster, Melah<3 = membre) reportés ci-dessous ; détail Neon dans l'issue #679.
- Bloc 3 (PR #682) : C089/D15 : correctif livré, preuve réelle attendue (causes : fiche `/potes/[id]` sans badge ni halo, mur filtrant les lignes de visibilité COMMUNITY, exclusifs boosters jamais attribués), B07 +10 % d’XP dans `awardXp`, B06 option `jeu` de `/tower-admin ajouter` ; commandes du testeur dans C078/C079 et ACTIVATION_TOUR.md. Réenregistrement des commandes Discord requis (manifeste modifié).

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

## Hors cahier : après le serveur maison (🚫)
VIP payant (C103), IA du bot (C096, C097, C098), bot permanent : détection d'activité Discord et du vocal (C101). Restent DANS le cahier : traduction (C095) et import automatique des rangs par API officielles gratuites (C102). Boosters Nitro : +10 % d'XP en plus du cosmétique (le futur VIP devra rester au-dessus).

## À faire par le testeur ZeyFro (Discord, pas de code)
- A02 : retirer les messages de départ Koya dans #bienvenue.
- A11 : retirer ou traduire le message TempVoice en anglais (#comment-gravir-la-tour).
- C005 : masquer aux membres les salons test-recette (texte + vocal).
- C005 : ranger les salons soirées, commandes-bot et interface dans les 7 espaces.

## Tableau

| ID | Élément | Source | Statut | Date (Paris) | Agent | Compte | Preuve | Reste |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| C001 | Budget gratuit : fonctions essentielles sans Nitro, boost ni service payant | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C001 (statut du cahier : Codé, allumé, non vérifié en réel) | — |
| C002 | Expérience quotidienne accessible depuis Discord (commandes, boutons, modales) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C002 (statut du cahier : ✅ Fait) | — |
| C003 | Actions GameNight → Discord sans doublon, interactions Discord → GameNight | CAHIER_FINAL + RECETTE_61 | ❌ | 29-30/11/2026 | Testeur navigateur | — | 29/11 et 30/11 (3 essais) : aucune annonce dans #🎮・soirées pour une soirée publique « Prévue » ; 2 cartes « Soirée validée » dans le fil (l'une éditée, l'autre avec l'heure périmée) ; en base, 13 `targetSlot` avec plusieurs SEND dans `NotificationDelivery` (détail dans l'issue #679) ; fil supprimé avec la soirée : OK ; Tests verts : `lib/notification-executor.integration.test.ts` ; contrôle SQL en Production du 25/11 : 9 group… | KO : B01 (ping du rôle de jeu seulement), B02, B03, B05 corrigés dans PR #674 (16 fichiers d'intégration soirées verts en local), à prouver en réel avec la procédure des lignes B01 à B05 ; carte publique #soirées (B01) reste à faire |
| C004 | Connexion non obligatoire pour Discord, obligatoire pour les fonctions avancées | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C004 (statut du cahier : ✅ Fait) | — |
| C005 | Sept espaces et organisation du serveur | CAHIER_FINAL + RECETTE_61 | 🟡 | 29-30/11/2026 | Testeur navigateur | Melah<3 + ZeyFro | 7 espaces présents, aucun salon vide ; Capture Discord datée ; procédure : PROCEDURES_PREUVES.md § C005 | Salons soirées, commandes-bot et interface hors des 7 espaces ; salons test-recette (texte + vocal) visibles des membres (à faire par ZeyFro, section dédiée) |
| C006 | Accueil immersif et parcours sans GameNight (panneau à 3 boutons) | CAHIER_FINAL + RECETTE_61 | ✅ | 29-30/11/2026 | Testeur navigateur | — | Fenêtre « Bienvenue dans la partie ! » en grand et à ≈630 px, 5 étapes de /bienvenue, « Plus tard » : masquée à 2 jours, revient à 4 jours ; Tests verts : `lib/tower-onboarding-panel.test.ts` ; essai réel à consigner | — |
| C007 | Sélection de jeux et d'intérêts modernisée plutôt que dupliquée (/role) | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C007 (statut du cahier : ✅ Fait) | — |
| C008 | Grades Régulars / Irregular / Ranker / High Ranker | CAHIER_FINAL + RECETTE_61 | ❌ | 30/11/2026 | Testeur navigateur | ZeyFro + Melah<3 | ❌ relevé 30/11 : rôle Irregular présent dans Discord (donné à Melah<3 par ZeyFro, 6 → 7 membres), /tower/palmares affiche "Rang : Régulars" ; corrigé dans PR #681 (synchro depuis Discord, cron `booster-sync`) puis cause constatée : la synchro ne tournait QUE dans `GET /api/cron/booster-sync` (cadence externe) et exige `DISCORD_BOOSTERS_ENABLED`, `TOWER_CHALLENGES_ENABLED`, `TOWER_IRREGULAR_GRANTS_ENABLED`, `DISCORD_BOT_TOKEN`, un lot rotatif de 100 membres, et un rôle résolu par `TOWER_IRREGULAR_DISCORD_ROLE_ID` sinon UN SEUL rôle non géré nommé exactement « Irregular » (casse et accents exacts, pas d’émoji ; doublon = rien) ; palmarès et profil lisent bien le grant via `getTowerPersonalProgress` ; ajout : synchro du membre à la connexion et au chargement de /tower/palmares (`syncMemberIrregularNow`, tâche `after()`, au plus 1 fois / 5 min, mêmes interrupteurs) ; Tests verts : `lib/tower-irregular-discord-sync.integration.test.ts`, `lib/tower-ranks.integration.test.ts` | TOWER_IRREGULAR_GRANTS_ENABLED absente du relevé Vercel du 30/11 (#679, 100/138 variables visibles) : à vérifier en premier. À revérifier par Melah<3 sur /tower/palmares après le passage du cron `booster-sync` (30 min) suivant le déploiement de #681 ; prérequis : `TOWER_IRREGULAR_DISCORD_ROLE_ID` renseignée (sinon repli sur le rôle nommé exactement « Irregular ») ; vérifier aussi les quatre grades/rôles dans Discord |
| C009 | Séparation des pouvoirs : un grade ne donne aucun droit d'administration | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C009 (statut du cahier : ✅ Fait) | — |
| C010 | Aucun nouveau rôle Discord permanent par étage | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C010 (statut du cahier : ✅ Fait) | — |
| C011 | Examen distinct des rôles techniques et historiques (admins, modération, jeux, bots, équi… | CAHIER_FINAL + RECETTE_61 | 🟡 | — | — | — | Capture Discord datée ; procédure : PROCEDURES_PREUVES.md § C011 | Procédure prête (PROCEDURES_PREUVES.md § C011), preuve à capturer par ChatGPT + Maxime |
| C012 | Étages infinis, stockés en base, affichés par le bot | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C012 (statut du cahier : ✅ Fait) | — |
| C013 | Le compteur démarre de zéro sans effacer les profils ni les historiques | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C013 (statut du cahier : ✅ Fait) | — |
| C014 | Étages obtenus par défis, barème +1 / +2 / +3, pas de double attribution | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C014 (statut du cahier : ✅ Fait) | — |
| C015 | Progression permanente entre saisons, arrivants tardifs sans rattrapage | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C015 (statut du cahier : ✅ Fait) | — |
| C016 | Bouton « Mon défi », 1 attribution toutes les 12 h, 48 h pour réaliser | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C016 (statut du cahier : ✅ Fait) | — |
| C017 | Défi d'équipe quotidien automatique, éligibilité et anti-abus | CAHIER_FINAL + RECETTE_61 | 🟡 | 01/12/2026 | Recette / IA MAIN | ZeyFro + Neon en lecture seule | À 07:54 Paris, /tower montre l’entrée « TEST RECETTE — équipe temporaire » ainsi qu’un défi solo. Les attributions historiques en base sont documentées pour le 25–29/11. Relevé précédent : Preuve réelle DB : `docs/RECETTE_61_LIGNES.md` § « Fiches de preuve réelle — 29/11/2026 » (attributions quoti… | Vérifier l’attribution d’équipe du 01/12 après 18:00 Paris, son affichage pour Melah et la notification attendue. |
| C018 | Deux réussites validées par jour au plus, même sous validations simultanées | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C018 (statut du cahier : ✅ Fait) | — |
| C019 | Variété des défis (gaming, créatifs, absurdes, coopération, hors jeu…) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C019 (statut du cahier : ✅ Fait) | — |
| C020 | Remplacement d'un défi si le jeu n'est pas possédé ; aucun achat obligatoire | CAHIER_FINAL + RECETTE_61 | 🟡 | 29/11/2026 | Testeur navigateur | Melah<3 + ZeyFro | /tower défi et /tower progression OK (Melah<3 29/11 22:36, ZeyFro 29/11 23:50) ; bouton « Remplacer » jamais vu (cause corrigée par B06 : option `jeu` de `/tower-admin ajouter`, #682) ; Tests verts : `lib/tower-challenge-replacement.integration.test.ts` | Preuve réelle du bouton « Remplacer » : réenregistrer les commandes, créer un défi avec `jeu:<appid Steam>` d'un jeu que le testeur ne possède pas (`/tower-admin ajouter … jeu:<appid>`), se le faire attribuer, constater le bouton « Remplacer » sur /tower et le remplacement (même nombre d'étages). Passe ✅ ensuite (règle 3)
| C021 | Propositions de défis par les grades élevés (≥ Ranker) | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C021 (statut du cahier : ✅ Fait (preuve automatisée multi-utilisateurs, décision du…) | — |
| C022 | Dépôt de preuve postérieur à l'attribution, avec code de preuve et consentement de public… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C022 (statut du cahier : ✅ Fait) | — |
| C023 | Les défis qui autorisent des preuves anciennes doivent l'indiquer explicitement | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C023 (statut du cahier : ✅ Fait) | — |
| C024 | Vote 24 h, 3 votants distincts, majorité stricte, pas d'auto-vote, égalité = refus, sans… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C024 (statut du cahier : ✅ Fait) | — |
| C025 | Contestations publiques et anti-abus (votes multiples, rejeux, non autorisés, double réco… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C025 (statut du cahier : ✅ Fait) | — |
| C026 | Aucune IA ne valide une preuve | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C026 (statut du cahier : ✅ Fait) | — |
| C027 | Annonce automatique des réussites (joueur ou équipe, défi, preuve publiable, difficulté,… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C027 (statut du cahier : ✅ Fait) | — |
| C028 | Information de publication au dépôt, données personnelles non exposées | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C028 (statut du cahier : ✅ Fait) | — |
| C029 | Animation : réussites marquantes, exploits insolites, distinctions humoristiques, résulta… | CAHIER_FINAL + RECETTE_61 | 🟡 | 01/12/2026 | Recette / IA MAIN | ZeyFro | À 07:33 Paris, la recette a enregistré un souvenir [TEST] dans /profil/lore/musee. /tower/palmares indique « Aucun défi validé cette semaine ». Relevé précédent : Aucun défi validé cette semaine (relevé testeur) ; Preuve automatisée : `lib/community-highlights.integration.test.ts`, `lib/tower-weekly-recap.integration.test… | Constater un exploit réellement validé dans le palmarès et l’envoi Discord. |
| C030 | Découvrir, créer, rejoindre une équipe, candidater, recruter | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C030 (statut du cahier : ✅ Fait (preuve automatisée multi-utilisateurs, décision du…) | — |
| C031 | Fiche d'équipe : nom, présentation, capitaine, membres, jeux, objectifs, critères de recr… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C031 (statut du cahier : ✅ Fait (preuve automatisée multi-utilisateurs, décision du…) | — |
| C032 | Identité visuelle d'une équipe | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C032 (statut du cahier : ✅ Fait) | — |
| C033 | Forums existants (recherche de joueurs, recrutement, projets) avec tags | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C033 (statut du cahier : ✅ Fait) | — |
| C034 | Équipes conservées dans GameNight : 2 à 8 membres, équipe unique, capitaine | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C034 (statut du cahier : ✅ Fait) | — |
| C035 | Critères de recherche : jeux, plateformes, disponibilités, mode compétitif ou détente, ni… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C035 (statut du cahier : ✅ Fait) | — |
| C036 | Critères de recherche : langue, préférences communautaires, habitudes de jeu, centres d'i… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C036 (statut du cahier : ✅ Fait) | — |
| C037 | Parcours « Qui joue ce soir ? », « Je cherche une partie », recherche par jeu, profils pu… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C037 (statut du cahier : ✅ Fait) | — |
| C038 | Proposition de partenaires compatibles | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C038 (statut du cahier : ✅ Fait) | — |
| C039 | Découverte des joueurs respectant leur choix de visibilité | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C039 (statut du cahier : ✅ Fait) | — |
| C040 | Profil : jeux favoris, plateformes, niveaux, disponibilités, préférences, tier list, hist… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C040 (statut du cahier : Preuve automatisée prête, contrôle réel restant) | — |
| C041 | Soirées : création, jeux, disponibilités, inscriptions, votes, rappels, annonces, coordin… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C041 (statut du cahier : ✅ Fait) | — |
| C042 | Calendrier communautaire sans second bot | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C042 (statut du cahier : ✅ Fait) | — |
| C043 | Tournois : inscriptions, règles, participants, résultats, annonces, classements | CAHIER_FINAL + RECETTE_61 | 🟡 | — | — | — | Scénario #662 : `tournament-c043.integration.test.ts`, organisateur et inscrits, création, inscriptions, résu… Correctif de bannière #745 validé le 01/12/2026 vers 19 h 50 (Paris), Production `31209a2b` : [TEST] C043 Deadlock affiche « Inscriptions ouvertes » sur `/accueil-v2` et figure dans « À venir » sur `/tournois`, avec le même lien de fiche. | Le scénario GameNight couvre inscriptions, résultats, classement et XP. Les annonces et fils Discord réels restent à vé… |
| C044 | Interfaces : « Ce soir », fiches de soirée, recherche de partie, roulette, calendrier, no… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C044 (statut du cahier : ✅ Fait) | — |
| C045 | Saisons accessibles aux arrivants tardifs | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C045 (statut du cahier : ✅ Fait) | — |
| C046 | Calendrier scolaire et saison d'été (S1 du 1er décembre au 31 mars, avril–juin, été, sept… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C046 (statut du cahier : ✅ Fait) | — |
| C047 | Classements individuel, saisonnier, permanent, historique, distinctions | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C047 (statut du cahier : ✅ Fait) | — |
| C048 | Classement d'équipes | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C048 (statut du cahier : ✅ Fait) | — |
| C049 | Réinitialisation saisonnière, étages conservés, historique, pas de salon par saison | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C049 (statut du cahier : ✅ Fait) | — |
| C050 | Récompenses : badges, titres, grades cosmétiques, distinctions de saison, Hall of Fame, p… | CAHIER_FINAL + RECETTE_61 | ✅ | 30/11/2026 | Test automatisé (CI) | — | Décision de Maxime du 30/11/2026 (issue #679) : preuve par test automatisé de la fin de saison simulée, `lib/tower-season-end-simulation.integration.test.ts` (CI) : attribution du podium, titres/cadres/badges, annonce soumise à approbation, rôle champion (octroi et retrait), droit du premier, Hall of Fame ; complété par `lib/tower-season-awards.integration.test.ts`, `lib/profile-customization.inte… | — |
| C051 | Aucun droit d'administration par récompense ; aucun cadeau payant sans budget | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C051 (statut du cahier : ✅ Fait) | — |
| C052 | Le Sommet : classements, Hall of Fame, Rankers, défis entre équipes, distinctions, exploi… | CAHIER_FINAL + RECETTE_61 | ✅ | 30/11/2026 | Test automatisé (CI) | — | Décision de Maxime du 30/11/2026 (issue #679) : preuve par test automatisé de la fin de saison simulée, `lib/tower-season-end-simulation.integration.test.ts` (CI) : attribution du podium, titres/cadres/badges, annonce soumise à approbation, rôle champion (octroi et retrait), droit du premier, Hall of Fame ; salons du Sommet lisibles (testeur 29-30/11) | — |
| C053 | Salons vocaux : groupes de jeu, équipes, événements, vocaux temporaires | CAHIER_FINAL + RECETTE_61 | 🟡 ⏳ | 29-30/11/2026 | Testeur navigateur | Melah<3 | Fil privé créé, Melah<3 « Synchronisé sur Discord », aucun vocal privé à T-30 ; Capture Discord datée ; procédure : PROCEDURES_PREUVES.md § C053 | ⏳ Test non concluant (pas de jeu retenu, Melah<3 n'avait pas accepté) : à refaire ; 30/11 : vocal privé de soirée à T-30 non vu (B09) : conditions à établir par le code, reste à faire ; 30/11 : soirée privée à 2 votants annulée « 0 dispo et possède le jeu » : correctif livré (le vote compte comme présence, raison par joueur sur le badge et l’annonce d’annulation), preuve réelle attendue |
| C054 | Permissions cohérentes, administrateurs vérifiés, salons privés protégés | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C054 (statut du cahier : ✅ Fait) | — |
| C055 | Journalisation des opérations sensibles | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C055 (statut du cahier : ✅ Fait) | — |
| C056 | Rôles de prestige séparés des rôles techniques ; permissions sensibles vérifiées avant ap… | CAHIER_FINAL + RECETTE_61 | 🟡 | — | — | — | Vérification du 25/11 avec !!ZeyFro : Administrateur désactivé sur les quatre grades. Lecture réelle du 27/11… | Retrait des trois permissions vocales de High Ranker en cours par ChatGPT (accord de Maxime du 28/11), puis revérificat… |
| C057 | Confidentialité des preuves, tickets et journaux de modération | CAHIER_FINAL + RECETTE_61 | 🟡 | 30/11/2026 | Testeur navigateur | Melah<3 | Signalement de Melah<3 du 30/11 (D14) confirmé « transmis en privé au staff » côté membre ; Preuve automatisée : `lib/moderation-confidentiality.integration.test.ts` | Ticket côté staff à constater ; avec M2, vérifier qu’il ne voit ni la preuve privée, ni le ticket, ni le journal de modération |
| C058 | Anti-abus : récompenses multiples, votes frauduleux, validations doubles, participation a… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C058 (statut du cahier : ✅ Fait) | — |
| C059 | Bot : commandes, boutons, menus, défis, preuves, votes, progression, événements, notifica… | CAHIER_FINAL + RECETTE_61 | 🟡 | 30/11/2026 | Testeur navigateur | ZeyFro | Vote ZeyFro OK : compteur édité dans le même message, sans doublon, fil créé, 2e clic = « Ton vote est enregistré » ; Réponses Discord observées le 25/11 ; procédure : PROCEDURES_PREUVES.md § C059 | Résultat du vote à la clôture : l'échéance se compte depuis le dépôt de la preuve (+24 h, +24 h une fois sans quorum), « 1 déc. 22:14 » = règle voulue, voir PROCEDURES_PREUVES.md § C059 ; vérifier `submittedAt` en base |
| C060 | Base de données : membres, équipes, défis, attributions, preuves, votes, récompenses, éta… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C060 (statut du cahier : ✅ Fait) | — |
| C061 | Migrations : structure vérifiée, sauvegarde, tests, retour arrière, validation de la basc… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C061 (statut du cahier : ✅ Fait) | — |
| C062 | Environnements distincts, aucune donnée de production en test | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C062 (statut du cahier : ✅ Fait) | — |
| C063 | Test : limite de 12 h entre deux attributions solo | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C063 (statut du cahier : ✅ Fait) | — |
| C064 | Test : expiration des défis à 48 h | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C064 (statut du cahier : ✅ Fait) | — |
| C065 | Test : deux réussites maximum par jour | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C065 (statut du cahier : ✅ Fait) | — |
| C066 | Test : votes de 24 h | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C066 (statut du cahier : ✅ Fait) | — |
| C067 | Test : minimum de trois votants | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C067 (statut du cahier : ✅ Fait) | — |
| C068 | Test : majorité réelle | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C068 (statut du cahier : ✅ Fait) | — |
| C069 | Test : égalités et absence de quorum | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C069 (statut du cahier : ✅ Fait) | — |
| C070 | Test : contestations | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C070 (statut du cahier : ✅ Fait) | — |
| C071 | Test : récompense attribuée une seule fois | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C071 (statut du cahier : ✅ Fait) | — |
| C072 | Test : attributions simultanées | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C072 (statut du cahier : ✅ Fait) | — |
| C073 | Test : permissions | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C073 (statut du cahier : ✅ Fait) | — |
| C074 | Test : isolation des communautés | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C074 (statut du cahier : ✅ Fait) | — |
| C075 | Test : bascule depuis les anciens étages | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C075 (statut du cahier : ✅ Fait) | — |
| C076 | Notifications configurables | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C076 (statut du cahier : Partiel) | — |
| C077 | Équipes : recruteurs (≤ 2), invités de tournoi, relance 48 h, expiration 7 j, 8 joueurs m… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C077 (statut du cahier : ✅ Fait (preuve automatisée multi-utilisateurs, décision du…) | — |
| C078 | Votes de preuves dans Discord : boutons ✅/❌, fil par preuve, votants ≥ 3 jours [#476] | CAHIER_FINAL + RECETTE_61 | 🟡 | 30/11/2026 | Testeur navigateur | Melah<3 + ZeyFro | Bouton « Remplacer » jamais vu : aucun défi n'exige de jeu précis ; vote ZeyFro observé (voir C059) ; Preuve automatisée : `lib/tower-discord-votes.integration.test.ts` (2 tests C078 ajoutés), `lib/tower-challen… ; **B06 (30/11, Claude Code)** : cause du bouton jamais vu = aucun moyen de déclarer un jeu exigé (ni `/tower-admin ajouter`, ni packs, ni propositions ne remplissaient `gameId`) ; option `jeu:<appid Steam>` ajoutée à `/tower-admin ajouter`, preuve automatisée `lib/tower-challenge-replacement.integration.test.ts` (test B06) ; paramètres : ACTIVATION_TOUR.md « Commandes du catalogue » | Résultat du vote à la clôture (30/11 22:36). B06 : réenregistrer les commandes, puis ZeyFro tape `/tower-admin ajouter titre:[TEST] Jeu exigé — Deadlock consigne:[TEST] Joue une partie de Deadlock et partage une capture de l'écran de fin avec ton code de preuve écrit dans le chat. Preuve postérieure à l'attribution, jamais réutilisée d'un autre défi. etages:1 jeu:1422450` ; un joueur possédant Deadlock tire ce défi (tirage aléatoire, 1 / 12 h), décoche « possédé », recharge /tower : bouton « Remplacer » attendu |
| C079 | Validation automatique Steam, repli sur le vote, « Signaler un doute » [#484] | CAHIER_FINAL + RECETTE_61 | 🟡 | 29-30/11/2026 | Testeur navigateur | ZeyFro | Steam de ZeyFro lié, bibliothèque publique, synchro OK ; Preuve automatisée : `lib/tower-steam-measure.integration.test.ts` (5 tests, 3 utilisateurs, API simulée) ; [… ; commande documentée (30/11, Claude Code) : ACTIVATION_TOUR.md « Commandes du catalogue » | Aucun défi mesurable attribué. Réenregistrer les commandes, puis ZeyFro tape `/tower-admin ajouter-mesure titre:[TEST] Steam — 30 minutes consigne:[TEST] Joue 30 minutes à Deadlock depuis l'attribution du défi. Validation automatique par ton temps de jeu Steam (profil public), plafonnée à 2 h par jour ; profil privé = preuve et vote. etages:1 mesure:temps appid:1422450 cible:30` (appid d'un jeu de SA bibliothèque Steam) ; tirage aléatoire, sans commande d'attribution ciblée ; puis le repli vote avec un profil privé |
| C080 | Soirées publique / candidature / privée, liste d'attente, espace temporaire [#480] | CAHIER_FINAL + RECETTE_61 | ⬜ ⏳ | 29-30/11/2026 | Testeur navigateur | Melah<3 | Fil privé créé, Melah<3 « Synchronisé sur Discord », aucun vocal privé à T-30 ; Tests verts : `lib/session-visibility.test.ts`, `lib/session-visibility.integration.test.ts`, `lib/session-sp… | ⏳ Test non concluant (pas de jeu retenu, Melah<3 n'avait pas accepté) : à refaire ; 30/11 : soirée publique « Prévue » non annoncée dans #soirées (B01, carte publique reste à faire) ; vocal à T-30 non vu (B09, reste à faire) |
| C081 | Tournois par équipes, score confirmé par les 2 capitaines, équilibrage par niveau [#488] | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C081 (statut du cahier : ✅ Fait (preuve automatisée multi-utilisateurs, décision du…) | — |
| C082 | /role : création automatique de rôles via la file, 1 par joueur et par semaine, alerte à… | CAHIER_FINAL + RECETTE_61 | ✅ | 30/11/2026 | Testeur navigateur | Melah<3 + ZeyFro | 30/11 09:35-09:50 : 1re demande /role « 9 Kings » acceptée ; 2e refusée (« prochaine demande possible le 7 décembre ») ; rôle créé avec 0 permission sur 51, porté par Melah<3 ; supprimé par ZeyFro (47 → 46 rôles) ; Trois preuves réunies : demande « Deadlock » par ZeyFro le 24/11, rôle créé en base le même jour (le flag est… | — |
| C083 | /projet : organisateur, date de fin, fils, archivage à 7 jours [#485] | CAHIER_FINAL + RECETTE_61 | 🟡 | 01/12/2026 | Recette / IA MAIN | Melah<3 + ZeyFro | Melah a vu l’organisateur, la date de fin, le fil public et l’état « Projet clôturé ». Le projet a disparu de /projets après suppression. Le bandeau du fil public a disparu, tandis que le message système est resté. ZeyFro n’a pas observé la confirmation. Relevé précédent : Projet créé, fil public dans #soirées ; preuve automatisée `lib/projects.integration.test.ts`. PR freebuff/c083-projets : projet clôturé affiché « Clôturé : plus de participants », « Clôturer » et « Supprimer » demandent une confirmation ; l'organisateur peut supprimer son projet (candidatures comprises) et la file supprime les fils Discord public et privé (`deleteThreadPermanently`) ; le fil privé n'est plus créé à la création mais à la PREMIÈRE validation d'un participant, et la page l'explique ; Tests verts : `lib/project-space-service.test.ts` (15), `lib/projects-rules.test.ts` (8) | Observer les confirmations avant action, le fil privé après première validation d’un participant et l’archivage à 7 jours. |
| C084 | « Jouer maintenant » (Rejoindre / Intéressé, 2 h) et rivalités d'équipes [#487] | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C084 (statut du cahier : ✅ Fait (preuve automatisée multi-utilisateurs, décision du…) | — |
| C085 | Notifications : MP ciblés, pings de rôle opt-in, centre in-app, jamais @everyone [#474] | CAHIER_FINAL + RECETTE_61 | ❌ | 29-30/11/2026 | Testeur navigateur | — | Voir C003 : aucune annonce de soirée publique, 2 cartes « Soirée validée », SEND multiples (issue #679) ; Tests verts : `lib/notification-kinds.test.ts` (MP seulement personnel, échec fermé), `lib/notification-polic… | KO : B01 (ping du rôle de jeu seulement), B02, B03, B05 corrigés dans PR #674 (16 fichiers d'intégration soirées verts en local), à prouver en réel avec la procédure des lignes B01 à B05 ; carte publique #soirées (B01) reste à faire |
| C086 | Console : scope OAuth connections, identifiants préremplis, plateformes, crossplay [#481] | CAHIER_FINAL + RECETTE_61 | 🟡 | 29-30/11/2026 | Testeur navigateur | Melah<3 | Connexion ordinaire : identify, email, guilds seulement ; « connexions » demandé après le consentement ; refus sans erreur, rien importé ; acceptation « Import terminé » ; Tests verts : `lib/discord-connections.test.ts`, `lib/game-platforms.test.ts` ; essai réel à consigner | Rien de prérempli pour Melah<3 (aucun compte lié) : refaire avec ZeyFro |
| C087 | Niveau par jeu et matchmaking (Débutant / Intermédiaire / Confirmé / Compétitif) [#468, #… | CAHIER_FINAL + RECETTE_61 | ✅ | 01/12/2026 vers 19 h 55 (Paris) | Recette / IA MAIN | ZeyFro | Le 01/12/2026 vers 19 h 55 (Paris), ZeyFro : /profil/parametres indique « Deadlock · Confirmé ». L’annonce [TEST] C087 porte « Niveau de jeu Confirmé ». Sur /joueurs, le filtre Deadlock + Confirmé « ou plus » affiche l’annonce ; Débutant « exactement » l’exclut. Relevé précédent : À 07:33 Paris, publication [TEST] sur Deadlock avec badge « Niveau de jeu Confirmé ». Filtre « Confirmé exactement » : 2 résultats ; « Compétitif ou plus » : 0. Le formulaire ne propose pas de choix du niveau. Relevé précédent : Scénario PostgreSQL multi-utilisateurs #654 : `game-levels-matchmaking.integration.test.ts` (4 utilisateurs),… | — |
| C088 | Signalement contextuel : ticket privé staff, aucune sanction automatique [#478] | CAHIER_FINAL + RECETTE_61 | 🟡 | 30/11/2026 | Testeur navigateur | Melah<3 | Signalement de Melah<3 transmis au staff le 30/11 à 09:59 (voir D14) ; Tests verts : `lib/discord-report-command.integration.test.ts` | Il faut un 2e signaleur sur le même message (chacun son ticket staff privé, sans sanction) |
| C089 | Boosters : rôle « Soutien de la Tour », mur des soutiens, salons boosters, retrait automa… | CAHIER_FINAL + RECETTE_61 | 🟡 | 01/12/2026 | Recette / IA MAIN | — | Le relevé de nuit signale une preuve DOM du correctif booster. Le détail des contrôles du mur, du cadre, du halo et du cycle de retrait reste à joindre. Relevé précédent : /boost OK (« booster depuis le 28/11 »), rôle « Soutien de la Tour » et salons présents, badge visible par ZeyFro sur son propre profil ; Tests verts : `lib/booster-support.test.ts` ; essai réel à consigner ; **Correctif C089/D15 + B07 (PR bloc 3)** — causes : `/potes/[id]` ne rendait ni badge ni halo (seul `/profil` de soi-même), le mur excluait toute ligne de visibilité même COMMUNITY (`profileVisibility: { is: null }`), les exclusifs boosters exigeaient un droit jamais attribué ; +10 % d'XP ajouté dans `awardXp` (arrondi demi vers le haut). Preuve automatisée : `lib/booster-public-xp.integration.test.ts` (4 tests, échouent sans le correctif) | Correctif en attente de preuve réelle (jamais ✅ sans elle) : après déploiement et un passage du cron booster-sync, Melah<3 ouvre /potes/<id ZeyFro> et voit badge « Booster The Tower » + halo ; ZeyFro équipe « Cadre Soutien » dans /profil/personnalisation et Melah le voit ; /soutiens liste ZeyFro et AlexGG ; ZeyFro gagne une XP (ex. vote) et l’historique XP (/profil/historique ou XpEvent) montre +10 % (15 → 17). /boost : réenregistrer les commandes (description modifiée) |
| C090 | Personnalisation du profil (couleurs, thèmes, cadres, effets, vitrine, entitlement sans p… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C090 (statut du cahier : ✅ Fait) | — |
| C091 | Tableau de bord staff v2 en lecture seule [#486] | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C091 (statut du cahier : ✅ Fait) | — |
| C092 | Tous les interrupteurs sont OFF par défaut | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C092 (statut du cahier : ✅ Fait) | — |
| C093 | Les écritures Discord passent par la file et l'executor, jamais en direct | CAHIER_FINAL + RECETTE_61 | 🟡 | 01/12/2026 | Recette / IA MAIN | ZeyFro + Neon en lecture seule | Le 01/12, 5 SEND Discord marqués SENT ont été créés après le déploiement #724 : 2 PROJECT_SYNC et 3 COMMUNITY_SYSTEM_ANNOUNCE. ZeyFro a relevé des erreurs terminales dans /admin/erreurs à 07:55. Relevé précédent : PR #613 : garde de non-contournement des imports Discord ; livraisons SENT dans Neon ; journal Vercel d'une n… Aucune cible n’a plus d’un SEND Discord en état SENT parmi les livraisons créées après le dernier déploiement. Ce relevé porte sur cinq livraisons et ne valide pas le parcours B02. Preuve automatique ajoutée le 01/12 (PR codex-style, `lib/session-announce.integration.test.ts`, test « C093 ») : soirée créée → mise en file par le producteur réel → executor réel avec le vrai résolveur SESSION et un client Discord simulé (aucun appel réseau) → ligne `announce` `SENT` avec `discordMessageId`/`discordChannelId`/`sentAt`, événement `SESSION`/`SESSION_CREATED`/`sourceId` de la soirée, `groupBy targetSlot` sans doublon (un seul SEND par cible) et date de la soirée présente dans le message posté. Deux messages Discord réels cités par Maxime : `1577380913376010240` (01/12 18:48) et `1576951262786756609` (30/11 14:21). | Écart : la lecture de production n’a pas été faite — aucun accès Neon en lecture seule (ni connecteur, ni CLI, ni `psql`) dans l’environnement de l’agent, donc les deux `discordMessageId` réels et l’unicité du SEND par `targetSlot` ne sont pas relevés en base. À exécuter si Maxime fournit cet accès. Le test prouve le comportement du code, pas l’état de la base de production. Corréler une même action avec le journal de la requête, le passage de l’executor et le message observé dans Discord. |
| C094 | Aucune IA ne valide une preuve ; récompenses cosmétiques | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C094 (statut du cahier : ✅ Fait) | — |
| C095 | Internationalisation (étapes à 10 000 puis 50 000 membres actifs) | CAHIER_FINAL | ⬜ | — | — | — | — | À coder : i18n complète français + anglais (tâche 4b). Livré pour la traduction par le navigateur : `<html lang="fr">` dans `layout.tsx` et garde anti-plantage Google Traduction (`components/TranslationGuard.tsx`, prouvé par `TranslationGuard.test.tsx`, 6 tests) |
| C096 | Concierge IA | CAHIER_FINAL | 🚫 | — | — | — | — | Hors cahier : après le serveur maison (décision du 29/11) |
| C097 | IA pour les contenus | CAHIER_FINAL | 🚫 | — | — | — | — | Hors cahier : après le serveur maison (décision du 29/11) |
| C098 | Validation IA des preuves | CAHIER_FINAL | 🚫 | — | — | — | — | Hors cahier : après le serveur maison (décision du 29/11) |
| C099 | Discord Activities | CAHIER_FINAL | ⬜ | — | — | — | — | Rien avant le lancement. Version minimale livrée derrière un interrupteur éteint (`DISCORD_GAME_VOTE_ACTIVITY_ENABLED`) : page intégrée `/discord/activity`, échange OAuth Discord et votes authentifiés. Reste : lister la soirée du jour dans la page, test d’intégration du vote, validation dans le client Discord (aucun compte Discord réel côté agent) |
| C100 | Améliorations visuelles Discord (tags, bannières, styles avancés) | CAHIER_FINAL | 🟡 | 30/11/2026 | Codex | — | `/profil` affiche les tags, la couleur, la bannière validée et les cosmétiques de profil déjà équipés sous `DISCORD_PROFILE_VISUALS_ENABLED` (fermé par défaut). Sans migration ni Gateway permanent. | Code dans la PR C100 ; les deux flags `/profil` et visuels restent à éteindre tant qu’aucune validation Discord réelle n’est faite. |
| C101 | Bot gateway permanent (activité Discord, temps en vocal, « 3 membres jouent à X ») | CAHIER_FINAL | 🚫 | — | — | — | — | Hors cahier : après le serveur maison (décision du 29/11) |
| C102 | Rangs importés via API officielles (Riot, Hypixel) | CAHIER_FINAL | ⬜ | — | — | — | — | Livré derrière un interrupteur éteint : cron `api/cron/game-rank-import`, fournisseurs Riot (LoL/TFT/Valorant), Faceit (CS2), Steam et Hypixel, `docs/CLES_API.md` avec les noms exacts des variables. Reste : fournir les clés, passer `GAME_RANK_IMPORT_ENABLED` à `true` et vérifier un import réel |
| C103 | VIP payant cosmétique et confort | CAHIER_FINAL | 🚫 | — | — | — | — | Hors cahier : après le serveur maison (décision du 29/11) |
| C128 | Potes = amis GameNight : demande d’ami à accepter, recherche par pseudo, non-ami : voit s… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C128 (statut du cahier : ✅ Fait) | — |
| C104 | Vision : parcours complet du joueur (découvrir, partenaires, soirées, équipes, Tour, défi… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C104 (statut du cahier : Sans code (action humaine ou Discord)) | — |
| C105 | Multigaming : aucun jeu imposé | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C105 (statut du cahier : ✅ Fait) | — |
| C106 | Lancement prioritairement francophone | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C106 (statut du cahier : ✅ Fait) | — |
| C107 | Ne pas annoncer le lancement comme terminé avant validation | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C107 (statut du cahier : ✅ Fait) | — |
| C108 | Principes d'organisation (noms, emojis, mobile, pas de salons vides, fils et panneaux) | CAHIER_FINAL + RECETTE_61 | 🟡 | 29-30/11/2026 | Testeur navigateur | — | Noms, emojis, icône OK ; Capture datée (procédure : PLAN_TESTS.md) | Bannière impossible : niveau 2 requis (4 boosts sur 7) |
| C109 | Règlement et validation d'accès : vérifier le rôle Régulars, tester comme un vrai nouveau… | CAHIER_FINAL + RECETTE_61 | ⬜ | 01/12/2026 | Recette / IA MAIN | Melah<3 | Aucun compte neuf disponible pendant la recette. Relevé précédent : Capture datée (procédure : PLAN_TESTS.md) | Observer le règlement, la validation YAGPDB et l’attribution de Régulars avec un compte neuf. |
| C110 | Onboarding natif Discord (option) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C110 (statut du cahier : ✅ Fait) | — |
| C111 | Direction artistique (Tower of God, science-fiction, holographique, humour) | CAHIER_FINAL + RECETTE_61 | 🟡 | 29-30/11/2026 | Testeur navigateur | — | Noms, emojis, icône OK ; Capture datée (procédure : PLAN_TESTS.md) | Bannière impossible : niveau 2 requis (4 boosts sur 7) |
| C112 | Éléments visuels à harmoniser (icône, bannière, cartes, classements, annonces) | CAHIER_FINAL + RECETTE_61 | 🟡 | 29-30/11/2026 | Testeur navigateur | — | Noms, emojis, icône OK ; Capture datée (procédure : PLAN_TESTS.md) | Bannière impossible : niveau 2 requis (4 boosts sur 7) |
| C113 | Ton communautaire (convivial, bienveillant, sans humiliation) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C113 (statut du cahier : ✅ Fait) | — |
| C114 | Suppression des 134 rôles Étage | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C114 (statut du cahier : ✅ Fait) | — |
| C115 | Pas de deux sources concurrentes (arrêt de l'attribution d'étages d'Atlas) | CAHIER_FINAL + RECETTE_61 | ⬜ | 01/12/2026 | Recette / IA MAIN | Melah<3 | Trois résultats de recherche « Atlas », datés de 2021 ou 2023 ; aucune activité d’attribution observée. La session Discord de ZeyFro demandait une reconnexion. Relevé précédent : Capture datée (procédure : PLAN_TESTS.md) | Contrôler les bots et le journal Discord côté admin, puis constater une attribution d’étage sans intervention d’Atlas. |
| C116 | Les défis encouragent découverte, coopération, créativité, humour | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C116 (statut du cahier : ✅ Fait) | — |
| C117 | Réutiliser et améliorer avant de remplacer | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C117 (statut du cahier : ✅ Fait) | — |
| C118 | YAGPDB : préserver et moderniser la validation et la sélection de rôles | CAHIER_FINAL + RECETTE_61 | 🟡 | 01/12/2026 | Recette / IA MAIN | Melah<3 | Dans #choisir-ses-rôles, réaction YAGPDB 📊 ajoutée (14 → 15) : le salon Sondages devient visible. Réaction retirée : salon masqué, état initial rétabli. Relevé précédent : Réaction 📊 → salon « sondages » visible, puis masqué au retrait ; Capture datée (procédure : PLAN_TESTS.md) | Vérifier les permissions du rôle et la validation d’accès du compte neuf (C109). |
| C119 | Atlas : préparer le remplacement de l'attribution des étages | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C119 (statut du cahier : ✅ Fait) | — |
| C120 | Ticket Tool : réparer et réutiliser le panneau d'assistance | CAHIER_FINAL + RECETTE_61 | 🟡 | 29-30/11/2026 | Testeur navigateur | Melah<3 + ZeyFro | #ticket-0039 créé par Melah<3 (« Demander de l'aide ») ; ZeyFro ne le retrouve pas (catégorie TICKETS vide) ; Capture datée (procédure : PLAN_TESTS.md) | Retrouver le ticket côté staff et le fermer (fermeture par le staff) |
| C121 | Appy : conserver son rôle dans les candidatures | CAHIER_FINAL + RECETTE_61 | ⬜ | 29-30/11/2026 | Testeur navigateur | — | Aucun panneau Appy sur le serveur (relevé testeur) ; Capture datée (procédure : PLAN_TESTS.md) | Aucun panneau Appy à tester : décider s'il faut le (re)publier, puis capture datée |
| C122 | Modération : auditer avant de choisir les mécanismes | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C122 (statut du cahier : ✅ Fait) | — |
| C123 | Protection anti-raid, anti-spam serveur et contrôle des bots et applications | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Capture datée (procédure : PLAN_TESTS.md) | Rendre vérifiable (procédure de capture) |
| C124 | Pas de système parallèle de profils, équipes ou progression | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C124 (statut du cahier : ✅ Fait) | — |
| C125 | Exigences générales (testable, documenté, vérifiable, mobile, sans effet sur les autres c… | CAHIER_FINAL + RECETTE_61 | 🟡 | 01/12/2026 | Recette / IA MAIN | Melah<3 + Neon en lecture seule | Capture datée (procédure : PLAN_TESTS.md) Melah à 390 px : /, /tower et /bibliotheque chargés sans débordement visible. Lecture Neon : deux communautés distinctes comptent 5 et 10 adhésions actives. | Contrôler l’isolation avec deux vues autorisées et vérifier les autres exigences de la procédure. |
| C126 | Vérification sur le résultat réel (code ≠ fonction active, déploiement ≠ commande Discord) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C126 (statut du cahier : ✅ Fait) | — |
| C127 | Développement communautaire (soirées hebdomadaires, créateurs, partenariats, réseaux soci… | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Capture datée (procédure : PLAN_TESTS.md) | Rendre vérifiable (procédure de capture) |
| D01 | Console : scope OAuth `connections` demandé seulement avec consentement explicite, facult… | CAHIER_FINAL + RECETTE_61 | 🟡 | 29-30/11/2026 | Testeur navigateur | Melah<3 | Connexion ordinaire : identify, email, guilds seulement ; « connexions » demandé après le consentement ; refus sans erreur, rien importé ; acceptation « Import terminé » ; Tests verts : `lib/discord-connections.test.ts`, `auth.connections.test.ts` ; capture en Production ; procédu… | Rien de prérempli pour Melah<3 (aucun compte lié) : refaire avec ZeyFro |
| D02 | Console : plateformes et identifiants préremplis depuis Discord, modifiables | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D02 (statut du cahier : ✅ Fait) | — |
| D03 | Console : ajout rapide de jeux par plateforme et « populaires sur ta plateforme » | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D03 (statut du cahier : ✅ Fait) | — |
| D04 | Console : champ crossplay sur la fiche jeu | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D04 (statut du cahier : ✅ Fait) | — |
| D05 | Défis : jamais de défi impossible sur les plateformes du joueur ; photo d'écran TV avec c… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D05 (statut du cahier : ✅ Fait) | — |
| D06 | Validation automatique : défis mesurables Steam validés par cron, profil privé = repli su… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D06 (statut du cahier : ✅ Fait) | — |
| D07 | Validation automatique : bouton « Signaler un doute » (membres éligibles) bascule en vote | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D07 (statut du cahier : ✅ Fait) | — |
| D08 | Notifications : MP uniquement pour ce qui vise personnellement le joueur | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D08 (statut du cahier : ✅ Fait) | — |
| D09 | Notifications : pings de rôle de jeu en opt-in + centre de notifications dans l'app, jama… | CAHIER_FINAL + RECETTE_61 | ❌ | 29-30/11/2026 | Testeur navigateur | — | Voir C003 : aucune annonce dans #🎮・soirées pour une soirée publique « Prévue » (issue #679) ; Tests verts : `lib/session-game-ping.integration.test.ts`, `lib/notification-kinds.test.ts`, `lib/notificatio… | KO : B01 (ping du rôle de jeu seulement), B02, B03, B05 corrigés dans PR #674 (16 fichiers d'intégration soirées verts en local), à prouver en réel avec la procédure des lignes B01 à B05 ; carte publique #soirées (B01) reste à faire |
| D10 | Notifications : annonces publiques seulement pour les moments marquants | CAHIER_FINAL + RECETTE_61 | ✅ | — | — | — | CAHIER_FINAL.md ligne D10 (statut du cahier : ✅ Fait) | — |
| D11 | Niveau par jeu : niveau déclaratif Débutant/Intermédiaire/Confirmé/Compétitif utilisé par… | CAHIER_FINAL + RECETTE_61 | ✅ | — | — | — | CAHIER_FINAL.md ligne D11 (statut du cahier : ✅ Fait) | — |
| D12 | Niveau par jeu : interface prête pour un rang importé (source DECLARED\/IMPORTED) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D12 (statut du cahier : ✅ Fait) | — |
| D13 | Groupes : 1 équipe principale ; projets et soirées illimités ; invité de tournoi d'une au… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D13 (statut du cahier : ✅ Fait) | — |
| D14 | Modération : commande « Signaler » → ticket privé staff, aucune sanction automatique, jou… | CAHIER_FINAL + RECETTE_61 | ✅ | 30/11/2026 | Testeur navigateur | Melah<3 | 1er signalement à 09:59 : « transmis en privé au staff, aucune sanction automatique » ; 2e signalement du même message à 10:02 refusé : « Tu as déjà signalé ce message » ; Tests verts : `lib/discord-report-command.integration.test.ts` | — |
| D15 | Boosters : rôle « Soutien de la Tour » sans permission, badge, mur des soutiens, salons r… | CAHIER_FINAL + RECETTE_61 | ⬜ | 30/11/2026 | Claude Code (correctif) ; relevé : Testeur navigateur | ZeyFro (booster) + Melah<3 | /boost OK (« booster depuis le 28/11 »), rôle « Soutien de la Tour » et salons présents, badge visible par ZeyFro sur son propre profil ; Tests verts : `lib/booster-support.test.ts` ; capture en Production ; procédure : PROCEDURES_PREUVES.md § D15 ; **Correctif C089/D15 + B07 (PR bloc 3)** — causes : `/potes/[id]` ne rendait ni badge ni halo (seul `/profil` de soi-même), le mur excluait toute ligne de visibilité même COMMUNITY (`profileVisibility: { is: null }`), les exclusifs boosters exigeaient un droit jamais attribué ; +10 % d'XP ajouté dans `awardXp` (arrondi demi vers le haut). Preuve automatisée : `lib/booster-public-xp.integration.test.ts` (4 tests, échouent sans le correctif) | Correctif en attente de preuve réelle (jamais ✅ sans elle) : après déploiement et un passage du cron booster-sync, Melah<3 ouvre /potes/<id ZeyFro> et voit badge « Booster The Tower » + halo ; ZeyFro équipe « Cadre Soutien » dans /profil/personnalisation et Melah le voit ; /soutiens liste ZeyFro et AlexGG ; ZeyFro gagne une XP (ex. vote) et l’historique XP (/profil/historique ou XpEvent) montre +10 % (15 → 17). /boost : réenregistrer les commandes (description modifiée) Preuve automatisée des cosmétiques ajoutée le 01/12 : `lib/booster-cosmetics-removal.test.ts` (5 tests) — boost terminé ⇒ plus aucun exclusif possédé ⇒ cadre « Soutien » plus rendu, choix conservé en base et réaffiché au retour du boost. |
| D16 | V2 : bot gateway permanent et rangs importés (documentation seulement) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D16 (statut du cahier : ✅ Fait) | — |
| D17 | Plus tard : VIP payant cosmétique ; champ d'entitlement sans aucun paiement implémenté | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D17 (statut du cahier : ✅ Fait) | — |
| D18 | Rappel : suppression des 134 rôles Étage avant la création automatique de rôles (action m… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D18 (statut du cahier : ✅ Fait) | — |
| D19 | Principe : tous les interrupteurs OFF par défaut, écritures Discord par la file et l'exec… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D19 (statut du cahier : ✅ Fait) | — |
| D20 | Principe : aucune IA ne valide une preuve ; récompenses cosmétiques | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D20 (statut du cahier : ✅ Fait) | — |
| A01 | Lien d'invitation Disboard vers #moderator-only, inconnus qui arrivent | AUDIT_VISUEL_20261123 | ✅ | 30/11/2026 00:05 | ChatGPT opérateur | ZeyFro | Trois invitations staff révoquées ; DISBOARD confirme le lien enregistré pour bienvenue après droits Voir/Créer invitation dans ce seul salon. Lien du site réorienté vers bienvenue | Contrôler le lien sur le prochain déploiement, sans refaire les invitations |
| A02 | #bienvenue vide pour Régulars, messages Koya de départ | AUDIT_VISUEL_20261123 | ❌ | 29-30/11/2026 | Testeur navigateur | — | Encore présent : messages de départ Koya dans #bienvenue | À faire par ZeyFro sur Discord (section dédiée) |
| A03 | Deux niveaux contradictoires (« Niveau 4 » / « Niveau d'XP 1 », 92 % / 15 %) : un seul « Niveau d'XP » | AUDIT_VISUEL_20261123 | ✅ | 29-30/11/2026 | Testeur navigateur | — | Corrigé : constat absent au relevé testeur | — |
| A04 | Saisons contradictoires (accueil « Saison 2 » / Tower « S3 · 2026 ») : aligner sur la saison Tower (S1 déc–mars) | AUDIT_VISUEL_20261123 | ✅ | 01/12/2026 | Recette / IA MAIN | ZeyFro | Le 01/12 à 07:33 Paris, accueil, /tower et /saisons : « S1 · 2026-2027 » en cours ; /tower/palmares : « Palmarès · S3 · 2026 · saison terminée ». Relevé précédent : Les deux pages lisaient déjà la même source, mais rien ne distinguait la saison en cours d'un palmarès : l'accueil dit maintenant « Saison en cours : S3 · 2026 » et le palmarès/distinctions « Palmarès · Été · 2026 · saison terminée » ; Tests verts : `src/lib/tower-season-labels.test.ts` | — |
| A05 | Admin → Messages Discord : « tout le monde peut gérer cette liste » → réservé aux admins, test d'autorisation | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A06 | Textes #annonces et #guide-de-la-tour « en préparation » | AUDIT_VISUEL_20261123 | ✅ | 29-30/11/2026 | Testeur navigateur | — | Corrigé : constat absent au relevé testeur | — |
| A07 | Icône du serveur cassée dans l'en-tête | AUDIT_VISUEL_20261123 | 🟡 | 29-30/11/2026 | Testeur navigateur | — | Incertain : icône cassée au premier chargement, puis lettre « T » | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A08 | Statistiques incohérentes (18 soirées/5 actifs puis 0/0 ; 8, 9 ou 10 membres) | AUDIT_VISUEL_20261123 | ✅ | 01/12/2026 à 18 h 05 (Paris) | Testeur navigateur | ZeyFro | Après stabilisation des compteurs, les deux accueils (`/` et `/accueil-v2`) affichent 19 soirées, 10 membres et Deadlock joué 9 fois. | — |
| A09 | Titres de niveau (1-4 « Recrue », 5 « Noob ») | AUDIT_VISUEL_20261123 | ✅ | 29-30/11/2026 | Testeur navigateur | — | Corrigé : constat absent au relevé testeur | — |
| A10 | Message YAGPDB en anglais dans #règlement | AUDIT_VISUEL_20261123 | ✅ | 29-30/11/2026 | Testeur navigateur | — | Corrigé : constat absent au relevé testeur | — |
| A11 | TempVoice non fonctionnel, catégories en anglais et en double | AUDIT_VISUEL_20261123 | 🟡 | 30/11/2026 00:10–00:18 | ChatGPT opérateur | ZeyFro | TempVoice installé sans Administrateur (286280720). Créateur et catégorie en français ; test muet : création, déplacement, Voix connectée, départ et disparition. Nom Salon de {OWNER_NICKNAME} enregistré via dashboard (à revalider) | Contrôle du message anglais signalé par le testeur dans comment-gravir-la-tour ; contrôle des doublons et du nom après sauvegarde |
| A12 | /notifications en 404 | AUDIT_VISUEL_20261123 | ✅ | 29-30/11/2026 | Testeur navigateur | — | Corrigé : constat absent au relevé testeur | — |
| A13 | Création de soirée : tout le monde coché par défaut, jargon (« Deadline de vote », « session », « rappel custom », {pote} {jeu} {heure}) | AUDIT_VISUEL_20261123 | 🟡 | 01/12/2026 | Recette / IA MAIN | — | Le relevé transmis par Maxime annonce ✅. Le détail de l’essai sur les participants par défaut et l’aide du rappel reste à joindre. Relevé précédent : Aide du rappel réécrite sans jeton : une phrase et un exemple concret ; les cases de participants ne sont plus cochées par défaut ; Tests verts : `src/app/sessions/rappel-personnalise-aide.test.ts` | Recontrôle testeur du formulaire de création de soirée (aide + participants) |
| A14 | Aucun salon indiqué pour le bot dans /aide | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A15 | « Guide » flottant, « Se déconnecter » en bas de l'accueil | AUDIT_VISUEL_20261123 | ✅ | 01/12/2026 vers 19 h 30 (Paris) | Testeur navigateur | ZeyFro | Production `b8bdcc23` : aucun bouton redondant sur `/` et `/accueil-v2` ; le lien du menu ouvre `/guide`. | — |
| A16 | Anglicismes (streak, wishlist, Tierlist, IGDB, « Animations activées », « À vérifier 108 ») | AUDIT_VISUEL_20261123 | 🟡 | 01/12/2026 | Recette / IA MAIN | — | Le relevé de nuit indique encore « Community leader » en anglais ; PR #736 en brouillon. Relevé précédent : Restes corrigés : accueil et accueil-v2 « Meilleure série en cours », classement des jeux titré en français (« Mon classement de jeux » au lieu de « Ma tierlist ») ; bibliothèque française depuis #568 ; Tests verts : `src/lib/vocabulaire-francais.test.ts`, `src/components/bibliotheque-vocabulaire.test.tsx` | Revalider la vitrine du profil et /profil/personnalisation après livraison. |
| A17 | Poubelle sur chaque jaquette de la Bibliothèque (confirmation obligatoire) | AUDIT_VISUEL_20261123 | 🟡 | 30/11/2026 | Freebuff | — | Constat absent du code : confirmation `RemoveGameConfirmDialog` livrée par #568 (aucun formulaire de retrait direct dans la grille) ; Tests verts : `src/components/bibliotheque-vocabulaire.test.tsx` (4 tests de la confirmation) | Recontrôle testeur : un clic sur la poubelle ouvre « Retirer <jeu> ? », « Annuler » ne retire rien |
| A18 | Pseudo insultant visible au classement (filtre de pseudos + signalement) | AUDIT_VISUEL_20261123 | ❌ | 01/12/2026 | Recette / IA MAIN | Melah<3 pour le contrôle du profil | Le relevé de nuit indique « kurwa » non masqué. Melah ne trouve pas de champ de nom d’affichage dans les paramètres, le compte ou la personnalisation ; le nom vient de Discord. Aucun changement de pseudo réalisé. Relevé précédent : Masquage livré : liste de mots par défaut + `PUBLIC_NAME_BLOCKED_WORDS`, « Joueur masqué » au classement, podiums, séries et Potes ; lien « Signaler ce pseudo au staff » vers la marche à suivre du guide (commande Discord « Signaler ») ; Tests verts : `src/lib/public-name.test.ts` | Après livraison du filtre, vérifier classement et Potes avec un nom de test approuvé. |
| A19 | Onglets admin qui débordent sur mobile | AUDIT_VISUEL_20261123 | 🟡 | 01/12/2026 | Recette / IA MAIN | ZeyFro + Melah<3 | À 488 px avec ZeyFro : 9 onglets admin sur deux lignes et cibles de 44 px, sans débordement. À 390 px avec Melah : le navigateur est bien à 390 px mais affiche seulement la page 404. Relevé précédent : Les onglets passaient déjà à la ligne ; les libellés se coupaient mal au milieu des mots. `whitespace-nowrap` sur chaque onglet, et le parcours Playwright `scripts/recette-parcours.mjs` vérifie à 390 px : aucun débordement, les 9 onglets entiers à l'écran, cible ≥ 44 px (capture `mobile-onglets-admin.png`) ; Tests verts : `src/components/admin/AdminTabs.test.tsx` | Vérifier les 9 onglets à 390 px avec un compte admin. |
| A20 | Titre « Ce soir, on joue à quoi ? » dupliqué | AUDIT_VISUEL_20261123 | ✅ | 29-30/11/2026 | Testeur navigateur | — | Corrigé : constat absent au relevé testeur | — |
| S01 | Autorisation de chaque route API et page admin (non-admin = 404/403) | SECURITE | ✅ | 01/12/2026 vers 19 h 31 et 19 h 58 (Paris) | Recette / IA MAIN | ZeyFro + Melah<3 | Le 01/12/2026 vers 19 h 31 (Paris), ZeyFro (admin) : HTTP 200 sur /admin, /admin/journal et /admin/erreurs. Le même jour, de 19:58:10 à 19:58:11 (Paris), Melah<3 (non-admin) : HTTP 404 sur les trois pages, sans redirection. /admin vérifié dans les données de navigation, /admin/journal et /admin/erreurs dans Réseau. Relevé précédent : En navigation directe, /admin : HTTP 200 avec page 404 et URL inchangée. /admin/journal : accueil affiché, URL finale /, HTTP 200 ; /api/admin/tower-preflight : HTTP 403 (Forbidden). Aucune donnée admin affichée. Relevé précédent : OK : gardes automatiques api-routes-auth, cron-routes-auth, admin-guards ; 228 actions serveur authentifiées (docs/SECURITE.md § S01) | — |
| S02 | IDOR : soirées, équipes, profils masqués, exports | SECURITE | ⬜ | 30/11/2026 | securite (Claude) | — | OK : accès soirée, canViewPote, client scopé, export limité à soi (docs/SECURITE.md § S02) | Preuve réelle : Melah<3 sur une soirée privée non invitée et un profil masqué (404) |
| S03 | Signature des interactions Discord | SECURITE | ⬜ | 30/11/2026 | securite (Claude) | — | Faible : signature Ed25519 OK ; fraîcheur de l’horodatage contrôlée chemin par chemin, absente du webhook d’événements (docs/SECURITE.md § S03) | Correctif livré (branche claude/securite-signature-fraicheur) : fraîcheur ±300 s centralisée dans verifyDiscordSignature, test discord-signature.test.ts ; preuve attendue : un clic de bouton et /gamenight setup fonctionnent toujours en Production |
| S04 | OAuth : state, scopes, refus | SECURITE | ⬜ | 30/11/2026 | securite (Claude) | — | OK : state/PKCE Auth.js, scopes identify email guilds, refus = accueil, state Steam à usage unique (docs/SECURITE.md § S04) | Preuve réelle : connexion Discord annulée ; retour Steam rejoué |
| S05 | Limites de débit | SECURITE | ⬜ | 30/11/2026 | securite (Claude) | — | Moyenne : limites en mémoire par instance, compteur partagé sur les actions sensibles (docs/SECURITE.md § S05) | Accepté pour l’ouverture ; à revoir si abus observé |
| S06 | CSP et en-têtes de sécurité | SECURITE | ⬜ | 30/11/2026 | securite (Claude) | — | Moyenne : CSP bloquante et en-têtes complets, reste script-src unsafe-inline (docs/SECURITE.md § S06) | CSP à nonce après l’ouverture ; relever les en-têtes réellement servis en Production. Preuve automatisée ajoutée le 01/12 : `lib/security-headers-server.test.ts` lit `next.config.ts` (nosniff, DENY, COOP, Referrer-Policy, Permissions-Policy, HSTS, CSP bloquante, Activité Discord seule encadrable). Relevé HTTP de Production toujours attendu |
| S07 | Secrets dans le dépôt et l'historique (gitleaks) | SECURITE | ⬜ | 30/11/2026 | securite (Claude) | — | Faible : aucun secret réel sur HEAD ni dans les 2 825 commits (recherche par expressions, gitleaks absent) (docs/SECURITE.md § S07) | Maxime : confirmer que l’hôte d’une URL de test historique n’est pas la base réelle ; gitleaks en CI à décider |
| S08 | npm audit + Dependabot | SECURITE | ⬜ | 30/11/2026 | securite (Claude) | — | Faible : npm audit 0 vulnérabilité le 30/11, Dependabot hebdomadaire ; pas d’audit en CI (docs/SECURITE.md § S08) | Correctif livré (branche claude/securite-npm-audit-ci) : npm audit --omit=dev --audit-level=high dans le job lint de la CI, test ci-npm-audit.test.ts ; Maxime : vérifier les alertes Dependabot dans GitHub |
| S09 | Requêtes SQL brutes (injection) | SECURITE | ⬜ | 30/11/2026 | securite (Claude) | — | OK : aucun SQL brut non paramétré dans l’application (docs/SECURITE.md § S09) | Preuve automatisée ajoutée le 01/12 : `lib/raw-sql-parameterized.test.ts` échoue si `$queryRawUnsafe`/`$executeRawUnsafe` réapparaît dans `src/app`, `src/lib` ou `src/components`, et exige au moins un usage paramétré réel |
| S10 | Suppression et export de compte : données réellement effacées | SECURITE | ⬜ | 01/12/2026 | Recette / IA MAIN | Melah<3 + Neon en lecture seule | /profil/compte propose l’export et la suppression avec confirmation. Aucun export ni suppression effectué. Aucune entrée observée dans AccountDeletionLog lors du relevé de 07:39. Relevé précédent : OK : chaque relation vers User classée et gardée par account-deletion-plan.test.ts (docs/SECURITE.md § S10) | Préparer un compte jetable autorisé, puis vérifier export, suppression et données résiduelles en lecture seule. |
| S11 | Contenus utilisateurs : XSS, liens, pseudos | SECURITE | ⬜ | 30/11/2026 | securite (Claude) | — | Faible : aucun HTML brut, liens membres limités à https, mentions Discord filtrées ; liens d’actualités Steam non filtrés (docs/SECURITE.md § S11) | Correctif livré (branche claude/securite-liens-steam) : seules les adresses https des actualités Steam sont gardées, test steam-news.test.ts ; preuve attendue : actualités toujours affichées sur l’accueil |
| S12 | Crons publics protégés par secret | SECURITE | ✅ | 01/12/2026 | Recette / IA MAIN | ZeyFro | À 07:31 Paris, GET /api/cron/notification-executor sans cookie ni en-tête : HTTP 401 et corps unauthorized, comme exigé par la procédure. Relevé précédent : OK : verifyCronRequest fail-closed, temps constant, Preview refusée, garde cron-routes-auth (docs/SECURITE.md § S12) | — |
| A21 | Défi expiré affiché « À réaliser » sur /tower | CONSTAT_20261129 | 🟡 | 29/11/2026 | — | — | — | Corrigé et fusionné (PR #666) ; à constater en réel avec Melah |
| A22 | Preuve Tower : 400 nu sur lien invalide | CONSTAT_20261129 | 🟡 | 01/12/2026 | Recette / IA MAIN | — | Le relevé transmis par Maxime annonce ✅ ; la réponse réellement affichée par Discord et le compte utilisé restent à joindre. | Corrigé dans la PR #668 (CI verte, à fusionner) ; à constater en réel dans Discord |
| A23 | Cron tower-steam-autovalidate : « Transaction not found » | CONSTAT_20261129 | 🟡 | 29/11/2026 | — | — | — | Corrigé et fusionné (PR #663) ; à constater au prochain passage du cron |
| A24 | Violation CSP « eval » (Zod) qui fige /bibliotheque, /, /sessions, /sessions/new | CONSTAT_20261129 | 🟡 | 01/12/2026 | Recette / IA MAIN | Melah<3 | Vers 07:30 Paris, /sessions, / et /bibliotheque chargés sans violation CSP eval/unsafe dans la console. Bruit d’extension Chrome seulement. | Contrôler la console sur le formulaire de /sessions lors de l’usage qui déclenchait Zod. |
| A25 | Fils Discord orphelins après suppression d'une soirée (cmx2a0kh, cmx29yr0, cmx29wxd, cmx0z0ll) | CONSTAT_20261129 | 🟡 | 01/12/2026 | Recette / IA MAIN | Melah<3 | Les six fils ciblés ne sont pas visibles dans la barre latérale Discord de Melah. Elle n’affiche que les fils actifs. Relevé précédent : Six fils ciblés supprimés après correspondance SQL/nom UI : cmx2a0kh, cmx29yr0, cmx29wxd, cmx24ifu, cmx0z0ll, cmwuswnq ; absents de la liste. Espace courant 1576678020738191410 de cmwuswnq préservé | Vérifier la liste des fils archivés avec un compte habilité si nécessaire. |
| A26 | Libellé « Visibilité : Publique » : une soirée sans jeu n'est pas annoncée | CONSTAT_20261129 | 🟡 | 01/12/2026 | Recette / IA MAIN | — | Le relevé transmis par Maxime annonce ✅. Le détail de la vérification du libellé et de l’absence d’annonce reste à joindre. Relevé précédent : Le formulaire de création dit maintenant qu'une soirée publique n'est annoncée dans #🎮・soirées que si un jeu est retenu après le vote ; PROCEDURES_PREUVES § C003 le rappelle ; Tests verts : `src/app/sessions/visibilite-annonce.test.ts` | Recontrôle testeur : créer une soirée publique sans jeu retenu, lire le libellé et constater l'absence d'annonce |
| A27 | Salons « verrouillés » (étiquette Discord « privé pour @everyone ») | CONSTAT_20261130 | ✅ | 29-30/11/2026 | Testeur navigateur | Melah<3 | Pas un bug : Melah<3 lit et écrit dans général, qui-joue-ce-soir et présentations | — |

| B01 | Soirée publique « Prévue » avec jeu retenu non annoncée dans #🎮・soirées | CONSTAT_20261130 | ⬜ | 30/11/2026 | — | — | — | Corrigé en partie dans PR #674 : le ping du rôle de jeu (seul message posté dans #soirées) est enfilé aussi à l'ajout de jeu, au tirage et à la clôture ; il exige un rôle de jeu unique et un abonné opt-in. Reste à faire : carte publique unique, éditée, dans #soirées pour les soirées PUBLIQUES (demande de Maxime), via la file. Test (ZeyFro organisateur, Melah invitée non admin, après déploiement de #674) : Melah s'abonne au ping du jeu, ZeyFro crée une soirée publique d'un seul jeu ; constater le ping du rôle dans #soirées, sans mention du créateur |
| B02 | Deux cartes « Soirée validée » dans le fil (une avec l'heure périmée) ; 13 targetSlot avec plusieurs SEND (#679) | CONSTAT_20261130 | ⬜ | 30/11/2026 | — | — | — | Carte doublon (résumé enfilé en plus à la validation) supprimée dans PR #674, à prouver en réel. Idempotence livrée (PR B02) : cause des 26 `session-space-provision` : une fenêtre de 10 min = un nouvel événement = un nouveau SEND ; les synchronisations d espace de soirée (`rearm`) ré-arment désormais l unique ligne du slot. Invitations en doublon (`invite:<user>`, `creator-member`) : établi par le code, aucun 2e message Discord. Ces slots ne sont PAS des messages mais des synchronisations d appartenance au fil privé (`add_thread_member_verified` / `remove_thread_member_verified`, PUT idempotent, état lu à l exécution dans `resolveInviteSync` / `resolveCreatorThreadMembership`). Les SEND multiples viennent des rejeux voulus : ajout d invité (`addSessionInviteAction`), réinvitation / révocation, candidature acceptée, réessai créateur (`retrySessionCreatorThreadSyncAction`, occurrence aléatoire) ; `claimNextDelivery` abandonne les anciens PENDING/FAILED (SKIPPED) et un ancien SENT ne produit rien de plus. Le schéma « le plus récent survit » est donc conservé (rearm inutile) ; preuve réelle attendue ; slots déjà en double en base non nettoyés. Test (ZeyFro organisateur, Melah invitée non admin, après déploiement de #674) : clôturer le vote ; une seule carte « Soirée validée », éditée ; SQL de C003 sur la soirée |
| B03 | Clôture sans vote : annulation silencieuse | CONSTAT_20261130 | ⬜ | 30/11/2026 | — | — | — | Corrigé dans PR #674, à prouver en réel : 0 vote + un seul jeu = retenu ; plusieurs = l'organisateur choisit (« Retenir ») ; aucun = reste en vote, annulation avec confirmation. Test (ZeyFro organisateur, Melah invitée non admin, après déploiement de #674) : soirée à deux jeux, aucun vote, échéance passée ; « Retenir » proposé, aucune annulation |
| B04 | Pas de nom de soirée | CONSTAT_20261130 | ⬜ | 30/11/2026 | — | — | — | Corrigé dans PR #674 (champ « Nom (facultatif) », migration `20261130100000_session_name`), à prouver en réel : nom visible sur la fiche, la liste et le titre de l'annonce Discord |
| B05 | Fil Discord laissé orphelin à la suppression d'une soirée | CONSTAT_20261130 | ⬜ | 30/11/2026 | — | — | — | Corrigé dans PR #674 (nettoyage du fil toujours enfilé, dans la transaction de suppression), à prouver en réel : supprimer une soirée annoncée, son fil disparaît. Script des fils orphelins existants : reste à faire (voir A25) |
| B09 | Aucun vocal privé à T-30 (soirée publique, fil privé créé, invitée non acceptée, pas de jeu retenu) | CONSTAT_20261130 | ⬜ | 30/11/2026 | — | — | — | Conditions établies par le code et écrites dans PROCEDURES_PREUVES.md § C053 étape 4 : pas de vocal pour une soirée PUBLIC (cas du 30/11, comportement voulu), ni en vote, ni sans invité actif, ni à moins de 2 personnes ; aucun bug de code constaté ; preuve réelle attendue avec une soirée privée ou sur candidature acceptée |

## Réconciliation opérateur — 30/11/2026 17:43 Paris

Main courant conservé pour tous les autres statuts : les relevés ci-dessous sont historiques (session de 00 h), non des preuves répétées cet après-midi. Le complément initial demandait C020 verte pour les commandes ; le cahier et le test la définissent comme le bouton Remplacer. C020 reste donc partielle selon la règle commune, sans affaiblir le test. Les échecs précédents du run 46322337497 (unitaires et tranche PostgreSQL 1) provenaient de cette différence de statut. Aucune relance identique ni correction applicative. Mise à jour de main dans la branche et conservation des lignes plus récentes, puis validation ciblée du compteur.

## Journal opérateur du 30 novembre 2026

### SELECT demandés — exécutés le 30/11 vers 00:04 Paris

Transaction Production explicitement READ ONLY ; résultats complets ci-dessous, sans mutation. Doublons = groupes de lignes SEND, pas preuve automatique de messages visibles en double.

#### Requête 1

```json
[
  {
    "targetSlot": "default-guild:TOURNAMENT:cmv56g6rp0001la067cq7jnnz:member:cmt2lnjzy0000l9043g7ni33a",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:TOURNAMENT:cmv56g6rp0001la067cq7jnnz:member:cmt6v5v8g0000jp04ei3edw8o",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:SESSION:cmue1hf440001js04mss9bayg:invite:cmue1hfer0005js04p99tp9ok",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:SESSION:cmv0ulk400001ld067kerxljp:creator-member",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:TOURNAMENT:cmx2atot60001lb07yev58xk8:member:cmw9mozms0000l808ae9ds4v4",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:SESSION:cmv0ptnl00001k206n5b2pcgx:invite:cmv0pu2sq0014k206s28cvmoh",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:TOURNAMENT:cmx0z28b2000ilh089mixnr0x:member:cmw9mozms0000l808ae9ds4v4",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:SESSION:cmue1hf440001js04mss9bayg:invite:cmue1hfk20007js040lrfdsaz",
    "count": "3"
  },
  {
    "targetSlot": "553922938101825536:ADMIN:cmwuswnqz0001jt07suzos0ly:session-space-provision",
    "count": "16"
  },
  {
    "targetSlot": "default-guild:TOURNAMENT:cmv56g6rp0001la067cq7jnnz:member:cmt3j06650000l404d080mthp",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:SESSION:cmue1hf440001js04mss9bayg:invite:cmue1hfpc0009js04kn7l2y05",
    "count": "3"
  },
  {
    "targetSlot": "default-guild:TOURNAMENT:cmuplf3rv0003jj04wudwdfl1:member:cmt2lnjzy0000l9043g7ni33a",
    "count": "2"
  }
]
```

#### Requête 2

```json
[
  {
    "channel": "DISCORD_CHANNEL",
    "transport": "BOT",
    "operation": "SEND",
    "status": "PENDING",
    "count": "2"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "transport": "BOT",
    "operation": "SEND",
    "status": "SENT",
    "count": "716"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "transport": "BOT",
    "operation": "SEND",
    "status": "FAILED",
    "count": "145"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "transport": "BOT",
    "operation": "SEND",
    "status": "SKIPPED",
    "count": "20"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "transport": "BOT",
    "operation": "EDIT",
    "status": "SENT",
    "count": "98"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "transport": "BOT",
    "operation": "EDIT",
    "status": "FAILED",
    "count": "5"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "transport": "BOT",
    "operation": "EDIT",
    "status": "SKIPPED",
    "count": "11"
  },
  {
    "channel": "DISCORD_DM",
    "transport": "BOT",
    "operation": "SEND",
    "status": "SENT",
    "count": "359"
  },
  {
    "channel": "DISCORD_DM",
    "transport": "BOT",
    "operation": "SEND",
    "status": "FAILED",
    "count": "72"
  },
  {
    "channel": "DISCORD_DM",
    "transport": "BOT",
    "operation": "EDIT",
    "status": "SENT",
    "count": "307"
  },
  {
    "channel": "DISCORD_DM",
    "transport": "BOT",
    "operation": "EDIT",
    "status": "SKIPPED",
    "count": "60"
  }
]
```

#### Requête 3

```json
[
  {
    "channel": "DISCORD_CHANNEL",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:TOURNAMENT:cmx2atot60001lb07yev58xk8:thread-delete"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:TOURNAMENT:cmx2atot60001lb07yev58xk8:member:cmw9mozms0000l808ae9ds4v4"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:TOURNAMENT:cmx2atot60001lb07yev58xk8:thread-invite"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:TOURNAMENT:cmx2atot60001lb07yev58xk8:member:cmt2lnjzy0000l9043g7ni33a"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:TOURNAMENT:cmx2atot60001lb07yev58xk8:thread"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:SESSION:cmx29wxda0001lb082rb9cwh0:invite:cmx29wxdi0002lb08lrugo0xh"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:SESSION:cmwuswnqz0001jt07suzos0ly:dm:reminder:1440:cmwkgrjy80000jn08ntly32wu"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:SESSION:cmwuswnqz0001jt07suzos0ly:dm:announce:cmt6v5v8g0000jp04ei3edw8o"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:SESSION:cmwuswnqz0001jt07suzos0ly:invite:cmwuswnr80002jt078d57pf6d"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmt2lnjzy0000l9043g7ni33a"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmwkgrjy80000jn08ntly32wu"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmt6v5v8g0000jp04ei3edw8o"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmuztq9hn0000l006rqm4krqa"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmt2yt82j0000la04wae2jjbn"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmt44wh6n0000jz04ci07v3sg"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmt2y1bhx0000l6042m8oxmnk"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmw22bx9m0000ju08p89b2yp3"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwl2hy6i0001jp08c770ojej:invite:cmwkgrjy80000jn08ntly32wu"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwl2hy6i0001jp08c770ojej:invite:cmt6v5v8g0000jp04ei3edw8o"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwl2hy6i0001jp08c770ojej:invite:cmt44wh6n0000jz04ci07v3sg"
  }
]
```

## Opérations réellement effectuées

| PR | État / SHA | Heure Paris | Migrations | Production / fumée |
| --- | --- | --- | --- | --- |
| [#669](https://github.com/ZeyFro/gamenight/pull/669) CSP Zod | Fusion opérateur `237237cb` | 29/11 23:48:28 | Aucun SQL modifié, aucun run attendu | READY, puis fumée ZeyFro accueil/Tower/bibliothèque réussie |
| [#668](https://github.com/ZeyFro/gamenight/pull/668) lien de preuve | Main intégrée dans la branche, CI intégralement verte, fusion `9337041d` | 29/11 23:54:15 | Aucun SQL modifié, aucun run attendu | READY sur `9337041d`, mêmes trois pages chargées |

Redéploiement groupé : `dpl_BcgAeoHy63rUigMGhRRNQpctaWPd`, READY sur `9337041d`. Aucun runtime error remonté par le connecteur sur les quinze dernières minutes au relevé. Ce contrôle ne garantit pas l’absence future de 500. Aucun test de dépôt répété : contrôles GitHub des têtes réellement fusionnées vérifiés. Aucun contournement des protections, aucune relance CI nécessaire.

### PR déjà faites avant cette session — pas de nouvelle fusion

| PR | SHA de fusion | Heure Paris le 29/11 |
| --- | --- | --- |
| #659 | `db161ea2` | 13:41:34 |
| #639 | `7860f79d` | 14:08:54 |
| #649 | `4058beec` | 18:26:19 |
| #642 | `c866a3dc` | 18:36:55 |
| #646 | `6a4d0721` | 13:47:24 |
| #640 | `5e58f299` | 13:54:27 |
| #658 | `e55d26a0` | 19:50:53 |
| #660 | `98388a42` | 20:04:30 |
| #661 | `438f292a` | 20:21:38 |
| #650 | `e99aed8e` | 20:35:06 |

Les dix états MERGED ont été recontrôlés via GitHub. #658/#660/#661 étaient déjà fusionnées avant la nouvelle condition portant sur S3 : aucune réécriture de leur historique. Les déploiements, migrations et fumées historiques ne sont pas tous revérifiés par cet opérateur.

## Vercel Production

Inventaire complet via l’interface connectée et sa requête de liste : **138 variables**, sans lecture/affichage de secrets. L’API du connecteur tronquait trente éléments ; la liste complète de l’interface a levé cette limite. Les interrupteurs/modes présents sont tous de type Plain après conversion des anciens réglages Sensitive. Les paramètres de secrets ne sont pas convertis.

- Trois modes explicitement `dry_run` : `RETENTION_CLEANUP_MODE`, `DISCORD_THREAD_CLEANUP_MODE`, `TEAM_CAPTAIN_HANDOVER_MODE`. Début de la fenêtre contrôlée : 29/11 vers 23:52 Paris ; **aucun execute avant le 06/12 à 23:52 et sept jours de journaux propres vérifiés**. Ce relevé ne prouve pas sept jours propres.
- Neuf anciens interrupteurs masqués remplacés par Plain `true` : rétention, présence vocale, alerte d’hébergement, Steam en jeu, fermeture/nettoyage des fils, exécuteur, annonces de soirées et de tournois. `CSP_REPORT_ENABLED` converti en Plain `true`.
- Web Push : paire VAPID générée une seule fois localement, clé privée enregistrée en Sensitive sans affichage, sujet HTTPS du site et clé publique configurés ; `WEB_PUSH_ENABLED=true`. **Réception sur téléphone non testée. Ne pas régénérer cette paire.**
- `TOWER_DISCORD_PREFLIGHT_ENABLED=true`. `TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED=false` : les trois identifiants approbateur/salon/rôle sont absents ; aucun destinataire inventé.
- Exclusions du plan conservées : `SESSION_VIDEO_ENABLED=false`, `DISCORD_ROLE_SELF_CREATION_ENABLED=false`, `COMMUNITY_AUTO_CREATE_ENABLED=false`, `COMMUNITY_SETUP_COMMAND_ENABLED=false`.
- Relais `PLAYER_CLASSIFIED_FORUM_RELAY_ENABLED` toujours absent/éteint : #639 fusionnée, garde HIDDEN et recontrôle à l’envoi relus dans `player-classified-forum.ts` / `player-classified-forum-runner.ts`, mais droit réel « Gérer les fils » du bot encore à confirmer. Ne pas activer avant ce contrôle.
- `DISCORD_COMMAND_REGISTRATION_ENABLED` absent : aucune réouverture de l’enregistrement temporaire.
- Le lien d’invitation du site pointait vers un salon sanction ; remplacé par une invitation permanente existante de bienvenue. Cette modification postérieure au redéploiement groupé exige le déploiement documentaire final pour être effective.

### Inventaire des interrupteurs présents (valeurs non secrètes uniquement)

| Valeur | Noms |
| --- | --- |
| true (89) | `ACCOUNT_DELETION_ENABLED` · `ADMIN_DASHBOARD_V2_ENABLED` · `CALENDAR_SUBSCRIPTIONS_ENABLED` · `COMMUNITY_ADMIN_ENABLED` · `COMMUNITY_CHANNELS_ENABLED` · `COMMUNITY_EXPRESSIONS_ENABLED` · `COMMUNITY_GAME_GRAVEYARD_ENABLED` · `COMMUNITY_HIGHLIGHTS_ENABLED` · `COMMUNITY_ISOLATION_ENABLED` · `COMMUNITY_PICKER_ENABLED` · `COMMUNITY_QUICK_POLLS_ENABLED` · `CSP_REPORT_ENABLED` · `DISCORD_BOOSTERS_ENABLED` · `DISCORD_BOOSTER_ENABLED` · `DISCORD_BOT_FREE_GAME_ANNOUNCE_ENABLED` · `DISCORD_BOT_INSTANT_SESSION_INVITE_ENABLED` · `DISCORD_BOT_SESSION_ANNOUNCE_ENABLED` · `DISCORD_BOT_TOURNAMENT_ANNOUNCE_ENABLED` · `DISCORD_CONNECTIONS_SCOPE_ENABLED` · `DISCORD_DM_ROULETTE_ENABLED` · `DISCORD_DM_SESSION_ENABLED` · `DISCORD_DM_TOURNAMENT_ENABLED` · `DISCORD_PLAYER_COMMAND_ENABLED` · `DISCORD_PLAYER_WRITE_ENABLED` · `DISCORD_PROFILE_COMMAND_ENABLED` · `DISCORD_PROJECT_COMMAND_ENABLED` · `DISCORD_PROJECT_WRITE_ENABLED` · `DISCORD_REPORT_COMMAND_ENABLED` · `DISCORD_ROLE_AUTOCREATE_ENABLED` · `DISCORD_ROLE_COMMAND_ENABLED` · `DISCORD_SESSION_COMMAND_ENABLED` · `DISCORD_SESSION_WRITE_ENABLED` · `DISCORD_TEAM_SPACES_ENABLED` · `DISCORD_THREAD_CLEANUP_ENABLED` · `DISCORD_THREAD_CLOSE_ON_END_ENABLED` · `DISCORD_TOURNAMENT_COMMAND_ENABLED` · `DISCORD_TOURNAMENT_WRITE_ENABLED` · `FREE_GAME_FEED_ENABLED` · `GAME_LEVELS_ENABLED` · `GAME_LEVELS_MATCHMAKING_ENABLED` · `GAME_PLATFORMS_ENABLED` · `GAME_PREPARATION_TIME_ENABLED` · `GUIDE_V2_ENABLED` · `HOME_V2_ENABLED` · `HOSTING_ALERT_ENABLED` · `LAUNCH_TEXTS_ENABLED` · `LEGAL_PAGES_ENABLED` · `MEDIA_PRIVACY_ENABLED` · `NAV_TOWER_ENABLED` · `NOTIFICATION_CENTER_ENABLED` · `NOTIFICATION_EXECUTOR_ENABLED` · `PAGE_TITLES_DYNAMIC_ENABLED` · `PAGE_TITLES_ENABLED` · `PLAYER_MATCHING_ENABLED` · `POTES_FRIENDS_ENABLED` · `PROFILE_CUSTOMIZATION_ENABLED` · `PROFILE_VISIBILITY_ENABLED` · `PROJECT_ORGANIZER_ENABLED` · `RETENTION_CLEANUP_ENABLED` · `ROULETTE_PLAYER_FILTER_ENABLED` · `SESSION_CHRONICLES_ENABLED` · `SESSION_PREPARATION_ENABLED` · `SESSION_SERIES_CANCEL_ENABLED` · `SESSION_VISIBILITY_ENABLED` · `SKIP_LINK_ENABLED` · `STEAM_NOW_PLAYING_ENABLED` · `TEAM_APPLICATIONS_ENABLED` · `TEAM_CAPTAIN_HANDOVER_ENABLED` · `TEAM_RECRUITERS_ENABLED` · `TEAM_RECRUITMENT_CRITERIA_ENABLED` · `TEAM_RIVALRIES_ENABLED` · `TOURNAMENT_PREDICTIONS_ENABLED` · `TOURNAMENT_SCORES_ENABLED` · `TOURNAMENT_TEAMS_ENABLED` · `TOWER_CHALLENGES_ENABLED` · `TOWER_CHALLENGE_PROPOSALS_ENABLED` · `TOWER_CHALLENGE_REPLACEMENT_ENABLED` · `TOWER_DISCORD_ANNOUNCE_ENABLED` · `TOWER_DISCORD_PREFLIGHT_ENABLED` · `TOWER_DISCORD_VOTES_ENABLED` · `TOWER_IRREGULAR_GRANTS_ENABLED` · `TOWER_ONBOARDING_PANEL_ENABLED` · `TOWER_SEASON_AWARDS_ENABLED` · `TOWER_STEAM_AUTOVALIDATE_ENABLED` · `TOWER_TEAM_DAILY_ENABLED` · `VOICE_PRESENCE_ENABLED` · `VOTE_VETO_ENABLED` · `WEB_PUSH_ENABLED` · `WHO_PLAYS_TONIGHT_ENABLED` |
| false | `COMMUNITY_AUTO_CREATE_ENABLED` · `COMMUNITY_SETUP_COMMAND_ENABLED` · `DISCORD_ROLE_SELF_CREATION_ENABLED` · `SESSION_VIDEO_ENABLED` · `TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED` |
| dry_run | `DISCORD_THREAD_CLEANUP_MODE` · `RETENTION_CLEANUP_MODE` · `TEAM_CAPTAIN_HANDOVER_MODE` |

## Neon — lecture seule, cible revalidée

Projet `misty-tooth-45335023`, branche `production` / `br-super-cell-b1ukvk08` (ready, primaire/par défaut). Transactions ouvertes avec `SET TRANSACTION READ ONLY`. **165 migrations enregistrées, toutes terminées, zéro annulée** ; 165 dossiers dans main. Aucun SQL de mutation ni migration exécutés par cet opérateur.

| Contrôle | Résultat observé | Limite |
| --- | --- | --- |
| NotificationDelivery SEND, groupement par targetSlot | 12 groupes avec plusieurs lignes | Ne prouve pas plusieurs messages Discord visibles ; pas de suppression/rejeu |
| États SEND | 1056 SENT, 217 FAILED, 20 SKIPPED, 1 PENDING | Compteurs historiques globaux, pas une recette récente |
| DiscordRoleRequest | 2 CREATED, dernière complétion 25/11 10:12:39 Paris | Aucun nouveau parcours de création exécuté |
| ModerationReport | 0 ligne, 0 ticket en file, 0 clôture | D14/C088 non validés par cette lecture |
| TowerSeasonAward | 0 ligne | C050 non verte ; aucun palmarès fabriqué |

### C050 — contrôles futurs

Automatisation dédiée `contr-le-c050-1er-d-cembre` créée pour **01/12/2026 00:15 et 00:30 Paris**, lecture seule. Vérifier récompenses S3, puis flags/logs si absentes à 00:30 ; supprimer cette seule automatisation après le second contrôle. Le cahier actuel indique zéro défi récompensé en S3 et premier palmarès S1 2026-2027 : consigner le constat sans transformer une absence attendue en panne, ni marquer C050 verte sans preuve.

## Discord — opérations et limites

- Session ZeyFro authentifiée par Maxime. Session GameNight Melah déconnectée, reconnexion OAuth ZeyFro, fumée des trois pages réussie ; aucune modification de données métier pour cette fumée.
- **A01 relevé initial (résolu dans le complément opérateur ci-dessous)** : invitation Disboard vers `moderator-only` et deux invitations vers `sanction` révoquées. Tableau des invitations contrôlé : plus de cible `moderator-only` ou `sanction`. Invitation permanente existante vers bienvenue conservée. **Le réglage de destination propre à Disboard reste à reconfigurer et vérifier**, sa précédente invitation est révoquée.
- **A02 lecture bienvenue OK** : Régulars autorisé explicitement à « Voir le salon » et « Voir les anciens messages », envoi refusé (salon d’accueil). Aucune synchronisation globale de permissions. Routage des départs Koya encore à contrôler.
- **A06 déjà fait** : phrase « équipes et ascension en préparation » absente des messages visibles d’annonces et guide-de-la-tour (salons chargés depuis leur début). Aucun autre texte modifié.
- **A10 déjà absent** : règlement chargé depuis le début, aucun message YAGPDB anglais visible ; aucune suppression effectuée.
- **A11 relevé initial (installation et test réalisés dans le complément ci-dessous)** : recherche TempVoice dans les rôles du serveur renvoie zéro rôle. Installation/intégration exacte, droits et parcours vocal restent à contrôler ; aucun Administrateur accordé.
- L’étiquette « Salon privé (verrouillé) » de général/qui-joue-ce-soir/présentations est visible pour Melah, mais **pas encore qualifiée comme bug ou non-bug** : comparaison complète des permissions et écriture non réalisées.
- Fils orphelins : relevé initial remplacé par les six suppressions contrôlées décrites dans le complément ci-dessous.
- Branche distante `claude/relaxed-volta-apx0pv` supprimée après contrôle #657 CLOSED et absence de PR ouverte sur cette branche ; absence revalidée par 404 de la référence GitHub.

## Prochaine reprise

Finir A01 (configuration Disboard), Koya/A02, permissions des trois salons et TempVoice/A11, puis contrôle du relais forum. Pas de nouvelle clé Riot/Faceit créée : aucune procédure spécifique ni besoin concret identifié dans cette session. Ne répéter aucune ligne terminée. Routine existante mise à jour pour cette mission ; routines 22 h/08 h et tâche Windows non modifiées. Quota Codex non mesurable, aucune garantie de réserve de 10 %.

---
## Complément opérateur — 30/11 vers 00:14 Paris

- #670 fusionnée à 00:12:50 Paris, SHA `7b47fa03`, CI verte sur `be05195d`. Le tableau et le compteur ci-dessus sont ceux de cette PR ; le journal antérieur ci-dessous décrit les relevés successifs, pas un autre tableau d’avancement.
- Dernier complément de Maxime appliqué aux lignes C020/C059/C078/C089/D15/C003/C085/D09/C006. Il remplace le complément précédent ; aucun statut rouge masqué par un ancien vert.
- #671 non fusionnée et laissée Draft, en attente du correctif B01. #673 non fusionnée : les lignes utiles sont reportées ici, fermeture et suppression de sa branche demandées par Maxime.
- B01–B08 : le texte exact du complément de Claude A n’a pas été trouvé dans #670/#673 ni dans les derniers commentaires #400 ; ne pas inventer B04/B05/B08. L’ajout des lignes et leur prise en compte dans le compteur (qui reconnaît actuellement C/D/A/S) restent à coordonner avec Claude A.
- Disboard : droits minimaux Voir/Créer invitation accordés à son membre dans bienvenue ; le bot a confirmé à 00:05 que l’invitation est enregistrée pour bienvenue. Aucune permission globale élargie.
- TempVoice : installation réussie sans Administrateur, permissions 286280720 ; configuration confirmée par le bot, catégorie et créateur en français. Test vocal à 00:10, microphone muet : création de « !!ZeyFro’s Channel », déplacement, Voix connectée ; déconnexion puis disparition observée. Le modèle automatique de nom reste anglais, à corriger dans son dashboard ; aucun Administrateur accordé.
- A25 : les six anciens fils sont supprimés, aucun ne reste dans la liste du salon. Correspondance SQL NotificationDelivery.discordThreadId et noms UI contrôlés, confirmation exacte avant chaque suppression. Pour cmwuswnq, fil ancien `1574796673379733610` supprimé ; espace courant `1576678020738191410` préservé. Aucun DELETE/UPDATE SQL.
- Rapport B01 publié à Claude A : https://github.com/ZeyFro/gamenight/issues/400#issuecomment-7264313052 . Les flags d’annonce/session relevés sont true, sauf vidéo et annonce des récompenses explicitement false. Aucun nom SOIREE trouvé. `DISCORD_BOT_SESSION_CHANNEL_ID=1551348735882170440` (identifiant non secret), différent de #soirées `1557465643849220126` et #annonces-gamenight `1557685767151820851`. Valeur laissée intacte pour le diagnostic.

### Valeur announceViaBot — dix dernières soirées encore en base

Colonnes exactes relues dans prisma/schema.prisma. Lecture Production READ ONLY : 9 true / 1 false ; toutes ces lignes sont PRIVATE. Les objets publics du testeur supprimés ne sont pas reconstituables par cette requête : aucune conclusion inventée sur leur ancien état.

```json
[
  {
    "id": "cmx24ifu30001jm08esby8qi9",
    "status": "CANCELLED",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": null,
    "date": "2026-12-05T21:00:00.000Z",
    "createdAt": "2026-11-29T17:38:58.347Z"
  },
  {
    "id": "cmx0z0ll20001lh08kqby2px3",
    "status": "CANCELLED",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": null,
    "date": "2026-11-29T19:00:00.000Z",
    "createdAt": "2026-11-28T22:17:21.734Z"
  },
  {
    "id": "cmwv9geoi0002jt07ys3mrl9m",
    "status": "CANCELLED",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": null,
    "date": "2026-11-26T23:22:00.000Z",
    "createdAt": "2026-11-24T22:22:58.387Z"
  },
  {
    "id": "cmwuswnqz0001jt07suzos0ly",
    "status": "SCHEDULED",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": "cmt2mgm3q001lla046jlps8tx",
    "date": "2026-11-29T20:45:00.000Z",
    "createdAt": "2026-11-24T14:39:43.164Z"
  },
  {
    "id": "cmwukb7vj0001l60769t9zxoi",
    "status": "CANCELLED",
    "announceViaBot": false,
    "visibility": "PRIVATE",
    "decidedGameId": null,
    "date": "2026-12-05T21:00:00.000Z",
    "createdAt": "2026-11-24T10:39:05.887Z"
  },
  {
    "id": "cmwns9c4s0001l3089gieuzds",
    "status": "DONE",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": "cmt2mgm3q001lla046jlps8tx",
    "date": "2026-11-19T21:00:00.000Z",
    "createdAt": "2026-11-19T16:47:11.788Z"
  },
  {
    "id": "cmwidoy7j0001jp08qtnudb69",
    "status": "DONE",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": "cmt2mgm3q001lla046jlps8tx",
    "date": "2026-11-16T18:00:00.000Z",
    "createdAt": "2026-11-15T22:00:35.119Z"
  },
  {
    "id": "cmwi19ile0001jv084hsokb9g",
    "status": "DONE",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": "2f61b171-9501-4db2-a8e3-f091f89b5272",
    "date": "2026-11-15T23:15:00.000Z",
    "createdAt": "2026-11-15T16:12:39.650Z"
  },
  {
    "id": "cmwdivpq10001i608naqsphzn",
    "status": "DONE",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": "2f61b171-9501-4db2-a8e3-f091f89b5272",
    "date": "2026-11-13T21:30:00.000Z",
    "createdAt": "2026-11-12T12:26:57.914Z"
  },
  {
    "id": "cmw88zg6t0001jh086lt5g560",
    "status": "DONE",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": "cmt2yu7n3001qla042zmtny3l",
    "date": "2026-11-09T21:00:00.000Z",
    "createdAt": "2026-11-08T19:51:05.141Z"
  }
]
```

### Variables d’annonce/session, relevé B01 (Production)

```text
TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED=false
SESSION_VIDEO_ENABLED=false
DISCORD_BOT_TOURNAMENT_ANNOUNCE_ENABLED=true
DISCORD_BOT_SESSION_ANNOUNCE_ENABLED=true
SESSION_VISIBILITY_ENABLED=true
DISCORD_SESSION_COMMAND_ENABLED=true
DISCORD_SESSION_WRITE_ENABLED=true
SESSION_PREPARATION_ENABLED=true
SESSION_SERIES_CANCEL_ENABLED=true
SESSION_CHRONICLES_ENABLED=true
DISCORD_BOT_INSTANT_SESSION_INVITE_ENABLED=true
DISCORD_BOT_FREE_GAME_ANNOUNCE_ENABLED=true
TOWER_DISCORD_ANNOUNCE_ENABLED=true
DISCORD_DM_SESSION_ENABLED=true
DISCORD_BOT_SESSION_CHANNEL_ID=1551348735882170440
```
