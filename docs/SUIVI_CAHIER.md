# Suivi : tout vert dans les cahiers

## Point du 27/12/2026, 18 h 45 UTC

- Corrections demandées : faites, « CORRECTIONS PRÊTES » posté sur #1180 (liste des PR à réunir et des conflits).
- Ajouts : fenêtre de partage Steam (#1250, éteinte), date des nouveautés (`WHATS_NEW_LAUNCH_DATE`, #1102), copie du secours après suppression (#1135), visuels 13, 14, 27, 31 et 52 refaits (#1200).
- Reste à Maxime : valider ces 5 visuels, lignes de `.env.example`, `HEALTH_CHECK_SECRET` dans le Worker, rôles de jeu cochés avant la mise en ligne.

## Point du 26/12/2026, 21 h 20 UTC

Le reste de cette page date du 25/12 : ses SHA sont dépassés, les têtes à jour sont celles des PR. Rien n’est fusionné.

| Lot | État | PR principales |
|---|---|---|
| 1 Menu | codé, CI verte | #1066 |
| 2 Défauts connus | codé, CI verte | #1071 #1074 #1136 #1062 |
| 3 Cahier | codé, CI verte | #1083 #1105 #1128 #1139 #1143 #1145 |
| 4 Import des cartes | codé, CI verte | #1036 #1110 |
| 5 Serveur maison | codé, CI verte, rien essayé sur le vrai serveur | #1045 #1048 #1052 #1053 #1135 #1182 |
| 6 Qualité V6 | codé, CI verte | #1114 #1121 #1124 #1126 #1141 #1146 #1147 |
| 7 Lancement | codé, rien publié | #1094 #1102 |
| 8 Visuels | à valider par Maxime | #1200 (ne pas fusionner) |

Répétition de Claude Code A (#1180, toutes les PR réunies) : verte sur 9a9e8090 ; #1232 et les derniers commits de #1204 et #1128 sont à réintégrer.

Issues [Recette] : au dernier relevé, aucune ouverte sans réponse ; Claude Code A les ferme après vérification. 94 PR ouvertes, aucun contrôle en échec.

À décider par Maxime : #1151 (avant d’allumer la bascule), #1173 (comportement gardé).

Refait le 25/12/2026 sur `claude/tout-reuni` (jamais fusionnée dans `main`). Une ligne par ligne des deux cahiers. Le vert se donne après l'essai en production par Maxime ; la source de vérité reste [ETAT.md](ETAT.md), non modifié ici.

États : `sur main` · `PR` (codé, non fusionné) · `hors périmètre` · `non vérifié`. SHA : tête de la PR réunie, ou `main 8e5ab561`.

## Vérification de la branche réunie (tête testée 0b7a0797)

- 28 PR ouvertes à la fin : toutes réunies sauf #1036 et #976.
- 200 migrations appliquées sur une base vide ; `prisma validate` vert ; les quatre nouvelles migrations (20261224100000, 110000, 120000, 140000) sont après la dernière de `main`.
- `tsc` vert ; `eslint` sans erreur (3 avertissements) sur les fichiers changés.
- `npm test` : 8 270 passés, 3 235 sautés (les tests d'intégration, sans base ici).
- `npm run test:postgres` : 11 500 passés, 1 échec attendu déclaré, 4 sautés, 2 fichiers refusés parce qu'ils exigent une autre base ; rejoués à part : `superlative-voting` 4/4 sur `gamenight_test`, `discord-team.e2e` 3/3 sur `gamenight_quality_tout`.
- `next build` vert.
- Non vérifié : aucun essai navigateur de la branche réunie, rien sur Vercel, Neon, le serveur maison ni Discord.

## Défauts et points à porter par les PR

- #1062 (défaut de la PR, corrigé ici seulement) : interblocage PostgreSQL quand les deux amis ouvrent la carte d'amitié en même temps (`src/lib/friend-card.ts`, trier la paire). À reporter sur #1062.
- #1062 avec #1045 : la carte d'amitié écrit des titres pendant l'affichage de `/potes/[id]`, donc erreur en lecture seule. Corrigé ici (`!isReadOnlyMode()` + test). Celle des deux fusionnée en dernier doit le porter.
- #1048 avec #1047, #1041, #1043 : routes sans minuteur (`faction-war` de #1047, `rank-roles-sync` de #1041 ; `tournament-badges` de #1043 est manuelle). Ordre conseillé : #1041, #1043, #1047 puis #1045, #1048, et #1048 porte les deux minuteurs, `appeler.sh`, `MANUELS` et docs/TACHES_SERVEUR.md. Si #1048 passe avant, chaque PR de route doit porter le sien.
- Conflits à prévoir aux fusions réelles : `docs/ALLUMAGES.md` (presque toutes), `prisma/schema.prisma` (#1061 après #1047 ou #1055), `src/app/cartes/page.tsx` (#1044 et #1060), récompenses fermées (#1049 et #1062 : ajouter `isClosedDuoReward` dans `src/lib/reward-gates.ts`).

## Cahier REATSU et cartes ([CAHIER_REATSU_TCG.md](CAHIER_REATSU_TCG.md))

| Ligne | État | PR | SHA | Reste à faire |
|---|---|---|---|---|
| E01 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| E02 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| E03 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| E04 | PR | #1041 | 48e7b949 | fusion ; rôles à valider par Maxime ; aucun essai sur un vrai Discord (hiérarchie, couleurs) |
| E05 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| R01 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| R02 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| R03 | PR | #1057 | e9f82383 | fusion ; worker vocal et vrai Discord jamais essayés |
| R04 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| R05 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| R06 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| R07 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| R08 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| R09 | PR | #1062 | d37df5be | fusion ; correctif « lecture seule » à reporter (voir défauts) ; essai en production |
| R10 | PR | #1046 | 02265b30 | fusion ; vraie commande Discord à enregistrer et essayer |
| R11 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| T01 | hors périmètre | — | — | cartes produites par Maxime ; import Minecraft à part (#1036 27fd5c30, non réuni, en dernier) |
| T02 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| T03 | hors périmètre | — | — | direction artistique : livraison des images par Maxime |
| T04 | PR | #1042 #1044 | 079d5efc 81997b84 | fusion (#1042 puis #1044, migration 20261224100000) ; boosters achetables sur main (#1040) ; essai à deux comptes |
| T05 | PR | #1042 #1044 #1058 | 079d5efc 81997b84 0d5a7867 | fusion ; essai à deux comptes ; aucun essai de charge |
| T06 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| T07 | PR | #1060 | 16ed1d5a | sur main, enrichi par la PR ; son jamais écouté, Safari, Firefox et vrai téléphone non essayés |
| T08 | sur main | #1019 | main 8e5ab561 | essai en production |
| T09 | hors périmètre | — | — | catalogue préparé hors code, validé par Maxime |
| Sommet | hors périmètre | — | — | cartes Sommet faites par Maxime, à la toute fin |
| V01 | PR | #1037 | d1501b48 | fenêtre des nouveautés sur main ; annonce Discord : fusion, puis rendu réel à voir |
| V02 | PR | #1034 | 5bdd13f9 | données sur main ; écran : visuel à valider par Maxime avant fusion |
| V03 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| V04 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| V05 | PR | #1061 | 400a5a19 | effets, polices, couleurs sur main ; salle des trophées et statut : PR ; cadres et bannières animées écartés par décision |
| V06 | PR | #1060 | 16ed1d5a | couleur et clair/sombre sur main ; packs, barre d'XP, victoires : PR |
| V07 | PR | #1049 | 83a9e927 | fusion ; visuels à valider ; fin de saison jamais jouée en réel |
| V08 | PR | #1054 | d8eb5ffc | après #1049 ; noms et design des grades à valider |
| V09 | sur main | — | main 8e5ab561 | constat du 24/12 dans le code, non revérifié ; essai en production |
| S01 | PR | #1049 | 83a9e927 | pass sur main ; cosmétiques de la saison 1 dans la PR ; validation des modèles par Maxime |
| S02 | PR | #1047 | 70402507 | fusion (migration 20261224110000) ; minuteur `faction-war` à porter (voir défauts) ; jamais passé par un planificateur réel |
| S03 | sur main | #1039 | main 8e5ab561 | essai en production (`YEAR_RECAP_ENABLED`) |
| J01 | PR | #1055 | 644169a0 | fusion (migration 20261224120000) ; clavier et lecteur d'écran non essayés |
| J02 | hors périmètre | — | — | argent réel, à la toute fin |
| H01 | PR | #1052 | e3365697 | charge essayée sur base locale seulement ; rien sur le serveur maison |
| H02 | PR | #1048 | 44871179 | fusion après #1041, #1043 et #1047 avec leurs minuteurs ; jamais essayé sur la VM |
| H03 | PR | #1045 #1052 #1053 | a4fe4044 e3365697 a1fe6ee1 | mode lecture seule, scripts et guide : rien essayé sur le serveur maison ni Cloudflare |
| H04 | sur main | #1038 | main 8e5ab561 | essai sur le serveur maison |
| H05 | PR | #1052 | e3365697 | aucun vrai message Telegram ; sonde jamais lancée sur la VM |

## Hors cahier ou transverse

| Sujet | PR | SHA | Reste à faire |
|---|---|---|---|
| Fin d'une soirée pas commencée | #1064 | 2574d7fc | fusion ; essai en production |
| Retouches téléphone V6 | #1050 | 9841630d | vrai téléphone (Safari iOS) |
| Menu des nouvelles pages | #1063 | 9bbe4274 | base `claude/tout-reuni` : à rebaser sur main après les lots |
| Victoires en équipe | #1043 | 3c12b63f | rattrapage `tournament-badges` juste après le déploiement (essai puis exécution) |
| Finitions sans carte tirable | #1058 | 0d5a7867 | suite complète côté CI |
| Heure des lacunes vocales | #1059 | af440691 | worker réel |
| Test du bilan stable | #1056 | f1c6f3b3 | — |
| Faux positif gitleaks | #1051 | e319500d | à fusionner en premier : il rend rouge le `lint` des autres PR |
| Import Minecraft en production | #1036 | 27fd5c30 | non réuni ici, à part |

Non réunie en plus de #1036 : #976 (dependabot, `@prisma/adapter-neon` 7 alors que Prisma reste en 6 ; modifie `package-lock.json`).

## Cahier principal ([CAHIER_FINAL.md](CAHIER_FINAL.md))

État recopié d'[ETAT.md](ETAT.md) et [ETAT_VERT.md](ETAT_VERT.md) ; aucune de ces lignes n'a été réessayée pour ce relevé. 128 lignes dans le tableau du cahier, C001 à C128 sans trou, alors que son en-tête en annonce 148 (✅ (ETAT) : 115, hors périmètre : 13). Les constats ouverts hors identifiant de cahier restent dans ETAT.md.

| Ligne | Élément | État | PR | SHA | Reste à faire |
|---|---|---|---|---|---|
| C001 | Budget gratuit : fonctions essentielles sans Nitro, boost ni service payant | ✅ (ETAT) | — | main 8e5ab561 | — |
| C002 | Expérience quotidienne accessible depuis Discord (commandes, boutons, modales) | ✅ (ETAT) | — | main 8e5ab561 | — |
| C003 | Actions GameNight → Discord sans doublon, interactions Discord → GameNight | ✅ (ETAT) | — | main 8e5ab561 | — |
| C004 | Connexion non obligatoire pour Discord, obligatoire pour les fonctions avancées | ✅ (ETAT) | — | main 8e5ab561 | — |
| C005 | Sept espaces et organisation du serveur | ✅ (ETAT) | — | main 8e5ab561 | — |
| C006 | Accueil immersif et parcours sans GameNight (panneau à 3 boutons) | ✅ (ETAT) | — | main 8e5ab561 | — |
| C007 | Sélection de jeux et d'intérêts modernisée plutôt que dupliquée (/role) | ✅ (ETAT) | — | main 8e5ab561 | — |
| C008 | Grades Régulars / Irregular / Ranker / High Ranker | ✅ (ETAT) | — | main 8e5ab561 | — |
| C009 | Séparation des pouvoirs : un grade ne donne aucun droit d'administration | ✅ (ETAT) | — | main 8e5ab561 | — |
| C010 | Aucun nouveau rôle Discord permanent par étage | ✅ (ETAT) | — | main 8e5ab561 | — |
| C011 | Examen distinct des rôles techniques et historiques (admins, modération, jeux, … | ✅ (ETAT) | — | main 8e5ab561 | — |
| C012 | Étages infinis, stockés en base, affichés par le bot | ✅ (ETAT) | — | main 8e5ab561 | — |
| C013 | Le compteur démarre de zéro sans effacer les profils ni les historiques | ✅ (ETAT) | — | main 8e5ab561 | — |
| C014 | Étages obtenus par défis, barème +1 / +2 / +3, pas de double attribution | ✅ (ETAT) | — | main 8e5ab561 | — |
| C015 | Progression permanente entre saisons, arrivants tardifs sans rattrapage | ✅ (ETAT) | — | main 8e5ab561 | — |
| C016 | Bouton « Mon défi », 1 attribution toutes les 12 h, 48 h pour réaliser | ✅ (ETAT) | — | main 8e5ab561 | — |
| C017 | Défi d'équipe quotidien automatique, éligibilité et anti-abus | ✅ (ETAT) | — | main 8e5ab561 | — |
| C018 | Deux réussites validées par jour au plus, même sous validations simultanées | ✅ (ETAT) | — | main 8e5ab561 | — |
| C019 | Variété des défis (gaming, créatifs, absurdes, coopération, hors jeu…) | ✅ (ETAT) | — | main 8e5ab561 | — |
| C020 | Remplacement d'un défi si le jeu n'est pas possédé ; aucun achat obligatoire | ✅ (ETAT) | — | main 8e5ab561 | — |
| C021 | Propositions de défis par les grades élevés (≥ Ranker) | ✅ (ETAT) | — | main 8e5ab561 | — |
| C022 | Dépôt de preuve postérieur à l'attribution, avec code de preuve et consentement… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C023 | Les défis qui autorisent des preuves anciennes doivent l'indiquer explicitement | ✅ (ETAT) | — | main 8e5ab561 | — |
| C024 | Vote 24 h, 1 votant distinct de l'auteur, majorité stricte, pas d'auto-vote, ég… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C025 | Contestations publiques et anti-abus (votes multiples, rejeux, non autorisés, d… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C026 | Aucune IA ne valide une preuve | ✅ (ETAT) | — | main 8e5ab561 | — |
| C027 | Annonce automatique des réussites (joueur ou équipe, défi, preuve publiable, di… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C028 | Information de publication au dépôt, données personnelles non exposées | ✅ (ETAT) | — | main 8e5ab561 | — |
| C029 | Animation : réussites marquantes, exploits insolites, distinctions humoristique… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C030 | Découvrir, créer, rejoindre une équipe, candidater, recruter | ✅ (ETAT) | — | main 8e5ab561 | — |
| C031 | Fiche d'équipe : nom, présentation, capitaine, membres, jeux, objectifs, critèr… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C032 | Identité visuelle d'une équipe | ✅ (ETAT) | — | main 8e5ab561 | — |
| C033 | Forums existants (recherche de joueurs, recrutement, projets) avec tags | ✅ (ETAT) | — | main 8e5ab561 | — |
| C034 | Équipes conservées dans GameNight : 2 à 8 membres, équipe unique, capitaine | ✅ (ETAT) | — | main 8e5ab561 | — |
| C035 | Critères de recherche : jeux, plateformes, disponibilités, mode compétitif ou d… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C036 | Critères de recherche : langue, préférences communautaires, habitudes de jeu, c… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C037 | Parcours « Qui joue ce soir ? », « Je cherche une partie », recherche par jeu, … | ✅ (ETAT) | — | main 8e5ab561 | — |
| C038 | Proposition de partenaires compatibles | ✅ (ETAT) | — | main 8e5ab561 | — |
| C039 | Découverte des joueurs respectant leur choix de visibilité | ✅ (ETAT) | — | main 8e5ab561 | — |
| C040 | Profil : jeux favoris, plateformes, niveaux, disponibilités, préférences, tier … | ✅ (ETAT) | — | main 8e5ab561 | — |
| C041 | Soirées : création, jeux, disponibilités, inscriptions, votes, rappels, annonce… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C042 | Calendrier communautaire sans second bot | ✅ (ETAT) | — | main 8e5ab561 | — |
| C043 | Tournois : inscriptions, règles, participants, résultats, annonces, classements | ✅ (ETAT) | — | main 8e5ab561 | — |
| C044 | Interfaces : « Ce soir », fiches de soirée, recherche de partie, roulette, cale… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C045 | Saisons accessibles aux arrivants tardifs | ✅ (ETAT) | — | main 8e5ab561 | — |
| C046 | Calendrier scolaire et saison d'été (S1 du 1er décembre au 31 mars, avril–juin,… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C047 | Classements individuel, saisonnier, permanent, historique, distinctions | ✅ (ETAT) | — | main 8e5ab561 | — |
| C048 | Classement d'équipes | ✅ (ETAT) | — | main 8e5ab561 | — |
| C049 | Réinitialisation saisonnière, étages conservés, historique, pas de salon par sa… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C050 | Récompenses : badges, titres, grades cosmétiques, distinctions de saison, Hall … | ✅ (ETAT) | — | main 8e5ab561 | — |
| C051 | Aucun droit d'administration par récompense ; aucun cadeau payant sans budget | ✅ (ETAT) | — | main 8e5ab561 | — |
| C052 | Le Sommet : classements, Hall of Fame, Rankers, défis entre équipes, distinctio… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C053 | Salons vocaux : groupes de jeu, équipes, événements, vocaux temporaires | ✅ (ETAT) | — | main 8e5ab561 | — |
| C054 | Permissions cohérentes, administrateurs vérifiés, salons privés protégés | ✅ (ETAT) | — | main 8e5ab561 | — |
| C055 | Journalisation des opérations sensibles | ✅ (ETAT) | — | main 8e5ab561 | — |
| C056 | Rôles de prestige séparés des rôles techniques ; permissions sensibles vérifiée… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C057 | Confidentialité des preuves, tickets et journaux de modération | ✅ (ETAT) | — | main 8e5ab561 | — |
| C058 | Anti-abus : récompenses multiples, votes frauduleux, validations doubles, parti… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C059 | Bot : commandes, boutons, menus, défis, preuves, votes, progression, événements… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C060 | Base de données : membres, équipes, défis, attributions, preuves, votes, récomp… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C061 | Migrations : structure vérifiée, sauvegarde, tests, retour arrière, validation … | ✅ (ETAT) | — | main 8e5ab561 | — |
| C062 | Environnements distincts, aucune donnée de production en test | ✅ (ETAT) | — | main 8e5ab561 | — |
| C063 | Test : limite de 12 h entre deux attributions solo | ✅ (ETAT) | — | main 8e5ab561 | — |
| C064 | Test : expiration des défis à 48 h | ✅ (ETAT) | — | main 8e5ab561 | — |
| C065 | Test : deux réussites maximum par jour | ✅ (ETAT) | — | main 8e5ab561 | — |
| C066 | Test : votes de 24 h | ✅ (ETAT) | — | main 8e5ab561 | — |
| C067 | Test : minimum d'un votant distinct de l'auteur | ✅ (ETAT) | — | main 8e5ab561 | — |
| C068 | Test : majorité réelle | ✅ (ETAT) | — | main 8e5ab561 | — |
| C069 | Test : égalités et absence de quorum | ✅ (ETAT) | — | main 8e5ab561 | — |
| C070 | Test : contestations | ✅ (ETAT) | — | main 8e5ab561 | — |
| C071 | Test : récompense attribuée une seule fois | ✅ (ETAT) | — | main 8e5ab561 | — |
| C072 | Test : attributions simultanées | ✅ (ETAT) | — | main 8e5ab561 | — |
| C073 | Test : permissions | ✅ (ETAT) | — | main 8e5ab561 | — |
| C074 | Test : isolation des communautés | ✅ (ETAT) | — | main 8e5ab561 | — |
| C075 | Test : bascule depuis les anciens étages | ✅ (ETAT) | — | main 8e5ab561 | — |
| C076 | Notifications configurables | ✅ (ETAT) | — | main 8e5ab561 | — |
| C077 | Équipes : recruteurs (≤ 2), invités de tournoi, relance 48 h, expiration 7 j, 8… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C078 | Votes de preuves dans Discord : boutons ✅/❌, fil par preuve, votants ≥ 3 jours … | ✅ (ETAT) | — | main 8e5ab561 | — |
| C079 | Validation automatique Steam, repli sur le vote, « Signaler un doute » [#484] | ✅ (ETAT) | — | main 8e5ab561 | — |
| C080 | Soirées publique / candidature / privée, liste d'attente, espace temporaire [#4… | hors périmètre | — | — | retiré (décision de Maxime) |
| C081 | Tournois par équipes, score confirmé par les 2 capitaines, équilibrage par nive… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C082 | /role : création automatique de rôles via la file, 1 par joueur et par semaine,… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C083 | /projet : organisateur, date de fin, fils, archivage à 7 jours [#485] | ✅ (ETAT) | — | main 8e5ab561 | — |
| C084 | « Jouer maintenant » (Rejoindre / Intéressé, 2 h) et rivalités d'équipes [#487] | ✅ (ETAT) | — | main 8e5ab561 | — |
| C085 | Notifications : MP ciblés, pings de rôle opt-in, centre in-app, jamais @everyon… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C086 | Console : scope OAuth connections, identifiants préremplis, plateformes, crossp… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C087 | Niveau par jeu et matchmaking (Débutant / Intermédiaire / Confirmé / Compétitif… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C088 | Signalement contextuel : ticket privé staff, aucune sanction automatique [#478] | ✅ (ETAT) | — | main 8e5ab561 | — |
| C089 | Boosters : rôle « Soutien de la Tour », mur des soutiens, salons boosters, retr… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C090 | Personnalisation du profil (couleurs, thèmes, cadres, effets, vitrine, entitlem… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C091 | Tableau de bord staff v2 en lecture seule [#486] | ✅ (ETAT) | — | main 8e5ab561 | — |
| C092 | Tous les interrupteurs sont OFF par défaut | ✅ (ETAT) | — | main 8e5ab561 | — |
| C093 | Les écritures Discord passent par la file et l'executor, jamais en direct | ✅ (ETAT) | — | main 8e5ab561 | — |
| C094 | Aucune IA ne valide une preuve ; récompenses cosmétiques | ✅ (ETAT) | — | main 8e5ab561 | — |
| C095 | Internationalisation (étapes à 10 000 puis 50 000 membres actifs) | ✅ (ETAT) | — | main 8e5ab561 | — |
| C096 | Concierge IA | hors périmètre | — | — | retiré (décision de Maxime) |
| C097 | IA pour les contenus | hors périmètre | — | — | retiré (décision de Maxime) |
| C098 | Validation IA des preuves | hors périmètre | — | — | retiré (décision de Maxime) |
| C099 | Discord Activities | hors périmètre | — | — | retiré (décision de Maxime) |
| C100 | Améliorations visuelles Discord (tags, bannières, styles avancés) | ✅ (ETAT) | — | main 8e5ab561 | — |
| C101 | Bot gateway permanent (activité Discord, temps en vocal, « 3 membres jouent à X… | hors périmètre | — | — | retiré (décision de Maxime) |
| C102 | Rangs importés via API officielles (Riot, Hypixel) | hors périmètre | — | — | retiré (décision de Maxime) |
| C103 | VIP payant cosmétique et confort | hors périmètre | — | — | retiré (décision de Maxime) |
| C128 | Potes = amis GameNight : demande d’ami à accepter, recherche par pseudo, non-am… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C104 | Vision : parcours complet du joueur (découvrir, partenaires, soirées, équipes, … | ✅ (ETAT) | — | main 8e5ab561 | — |
| C105 | Multigaming : aucun jeu imposé | ✅ (ETAT) | — | main 8e5ab561 | — |
| C106 | Lancement prioritairement francophone | ✅ (ETAT) | — | main 8e5ab561 | — |
| C107 | Ne pas annoncer le lancement comme terminé avant validation | ✅ (ETAT) | — | main 8e5ab561 | — |
| C108 | Principes d'organisation (noms, emojis, mobile, pas de salons vides, fils et pa… | hors périmètre | — | — | retiré (décision de Maxime) |
| C109 | Règlement et validation d'accès : vérifier le rôle Régulars, tester comme un vr… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C110 | Onboarding natif Discord (option) | ✅ (ETAT) | — | main 8e5ab561 | — |
| C111 | Direction artistique (Tower of God, science-fiction, holographique, humour) | hors périmètre | — | — | retiré (décision de Maxime) |
| C112 | Éléments visuels à harmoniser (icône, bannière, cartes, classements, annonces) | hors périmètre | — | — | retiré (décision de Maxime) |
| C113 | Ton communautaire (convivial, bienveillant, sans humiliation) | ✅ (ETAT) | — | main 8e5ab561 | — |
| C114 | Suppression des 134 rôles Étage | ✅ (ETAT) | — | main 8e5ab561 | — |
| C115 | Pas de deux sources concurrentes (arrêt de l'attribution d'étages d'Atlas) | ✅ (ETAT) | — | main 8e5ab561 | — |
| C116 | Les défis encouragent découverte, coopération, créativité, humour | ✅ (ETAT) | — | main 8e5ab561 | — |
| C117 | Réutiliser et améliorer avant de remplacer | ✅ (ETAT) | — | main 8e5ab561 | — |
| C118 | YAGPDB : préserver et moderniser la validation et la sélection de rôles | ✅ (ETAT) | — | main 8e5ab561 | — |
| C119 | Atlas : préparer le remplacement de l'attribution des étages | ✅ (ETAT) | — | main 8e5ab561 | — |
| C120 | Ticket Tool : réparer et réutiliser le panneau d'assistance | ✅ (ETAT) | — | main 8e5ab561 | — |
| C121 | Appy : conserver son rôle dans les candidatures | hors périmètre | — | — | retiré (décision de Maxime) |
| C122 | Modération : auditer avant de choisir les mécanismes | ✅ (ETAT) | — | main 8e5ab561 | — |
| C123 | Protection anti-raid, anti-spam serveur et contrôle des bots et applications | ✅ (ETAT) | — | main 8e5ab561 | — |
| C124 | Pas de système parallèle de profils, équipes ou progression | ✅ (ETAT) | — | main 8e5ab561 | — |
| C125 | Exigences générales (testable, documenté, vérifiable, mobile, sans effet sur le… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C126 | Vérification sur le résultat réel (code ≠ fonction active, déploiement ≠ comman… | ✅ (ETAT) | — | main 8e5ab561 | — |
| C127 | Développement communautaire (soirées hebdomadaires, créateurs, partenariats, ré… | hors périmètre | — | — | retiré (décision de Maxime) |

## Point du 25/12, après-midi (remplace les états ci-dessus en cas d'écart)
Rien n'est fusionné dans `main` (`054120d5`). Base Neon bloquée jusqu'au 1er janvier : aucune PR avec migration avant son retour. La répétition des fusions est dans #1069 (autre session, ne pas fusionner).

| Ordre | PR | Sujet | Migration |
|---|---|---|---|
| 1 | #1056 | test instable du bilan | |
| 2 | #1067, #1068, #1064 | #1065, mémoire Docker, soirées futures | |
| 3 | #1045 → #1048 → #1052 → #1053 | lecture seule, serveur, PostgreSQL 18, guide | |
| 4 | #1041 | rangs Discord | |
| 5 | #1042 → #1044 | cartes, échanges | 20261224100000 |
| 6 | #1047 | factions | 20261224110000 |
| 7 | #1055 | mini-jeux | 20261224120000 |
| 8 | #1061 | trophées et statut | 20261224140000 |
| 9 | #1049 → #1054 → #1060 | cosmétiques, rayons, spectacle | |
| 10 | #1062 | carte d'amitié (conflit avec #1049) | |
| 11 | #1046, puis #1066 | assistant, menu | |
| libre | #1034, #1037, #1043, #1050, #1057, #1058, #1059 | | |

Reste à faire : lot 19 incomplet (pas deux passes de suite sans nouveau bug) ; deux défauts relevés dans « Récompenses » (badges « Légende »/« LÉGENDE », récompenses de soirée en double).

## Relecture du cahier REATSU, ligne par ligne (26/12, lot 3)

Code lu : `claude/tout-reuni` à 2191cac2. « Fait » = le code existe et a ses tests ; l'allumage et l'essai réel restent à part (docs/ALLUMAGES.md).

| Ligne | État | Preuve | Reste |
|---|---|---|---|
| E01 | Fait | `prisma/schema.prisma:2291`, `src/lib/seasons.ts:48` (la saison ne remet à zéro que `xpTotal`) | — |
| E02 | Fait | `src/lib/tower-ranks.ts:7` | — |
| E03 | Fait | `src/lib/xp.ts:154` | — |
| E04 | Fait (#1041) | `src/lib/discord-rank-roles-rules.ts:16` | Rôles à valider par Maxime (lot 7) |
| E05 | Fait | `src/lib/steam-play-xp-rules.ts:9` | — |
| R01 | Fait | `src/lib/steam-play-xp.ts:43` | — |
| R02 | Fait | `src/lib/steam-play-xp-rules.ts:127` | « Potes » lu comme membres de la communauté |
| R03 | **Partiel** (#1057) | `src/lib/voice-party.ts` | Seulement pendant une soirée, avec accord par soirée, sans XP. Hors soirée, rien n'est enregistré : demande le bot permanent (après le serveur maison, comme le dit la ligne) |
| R04 | Fait | `src/lib/session-validated-bonus.ts:15` | — |
| R05 | Fait | `src/lib/steam-play-xp-rules.ts:25` (plafond et contrôle `playtime_forever`) | — |
| R06 | Fait | `src/app/profil/parametres/parametres-view.tsx:354` | Vocal : accord par soirée seulement |
| R07 | Fait | `src/lib/discord-community-commands.ts:63`, `tower-onboarding-panel.ts` | — |
| R08 | Fait | `src/lib/missions/catalog.ts:14`, `missions/chest-rules.ts:14` | — |
| R09 | Fait (#1062) | `src/lib/pote-affinity.ts:10`, `friend-card-rules.ts:9` | — |
| R10 | Fait par #1139 | `src/lib/discord-assistant-command.ts:74` | Créer depuis Discord : `creer: Oui`, commande à réenregistrer |
| R11 | Fait par #1083 | `src/app/tournois/page.tsx`, `discord-tournament-commands.ts` | « /tower equipe » : lot 2. Forum « recrutement-équipes » (`tower-forums.ts:21`) non renommé : question ouverte |
| T01 | Hors lot | — | Cartes : à créer par Maxime (import : lot 4) |
| T02 | Fait ; effets par #1128 | `src/components/tcg/TcgCard.module.css` | Effets à valider à l'œil |
| T03 | Hors lot | — | Design |
| T04 | Fait ; cartes d'exploit par #1105 | `src/lib/tcg/exclusive-unlocks.ts` | Remplir `data/cartes/exclusives.json` |
| T05 | Fait | `src/lib/tcg/duplicate-rules.ts:13`, `src/lib/friends.ts` ; blocage/signalement #1042 | — |
| T06 | Fait | `src/lib/tcg/profile-rules.ts:12` | — |
| T07 | Fait (#1060) | case « animation » | Animation à valider |
| T08 | Fait | `src/lib/discord-cards-command.ts:34`, `tcg/rare-pull-announce.ts:18` | — |
| T09 | Hors lot | — | Contenu |
| V01 | Fait (#1037) | fenêtre des nouveautés | Contenu : lot 7 |
| V02 | Fait (#1034) | `src/lib/idea-box/service.ts:66` | — |
| V03 | Fait | `src/components/shop/WeeklyShop.tsx` | — |
| V04 | Fait | `src/components/v6/V6Studio.tsx` (« Essayage ») | — |
| V05 | Fait (main, #1061) | `src/lib/profile-cosmetics.ts` | Cadres holographiques : écartés (décision « pas de cadre ») |
| V06 | Fait (#1060) | `src/app/profil/apparence/AppearanceForm.tsx`, `CelebrationConfetti.tsx` | — |
| V07 | Fait (#1049, puis #1145 au-delà de l’étage 100) | `src/lib/profile-cosmetics.ts:105` | Titres « Étage N » de 110 à 400 |
| V08 | Fait | `src/lib/grade-shelves.ts` | Décision du 25/12 : Diamant et Légende n'ouvrent pas de rayon de plus |
| V09 | Fait | `src/lib/xp.ts:154` | — |
| S01 | Fait par #1143 | `src/lib/season-pass/theme.ts`, `data/pass-saisons.json`, `docs/PASS_SAISON.md` | Noms et couleurs des thèmes à valider ; pas de cadre (décision) |
| S02 | Fait (#1047) | `src/lib/faction-war/service.ts` | — |
| S03 | Fait | `src/app/bilan/[year]/page.tsx` | — |
| J01 | Fait (#1055) | `src/app/mini-jeux/page.tsx` | Onglet : lot 1 |
| J02 | Hors lot | — | Argent réel |
| H01 | Lot 5 | `deploy/essai-charge.mjs` (#1052) | Voir lot 5 |
| H02 | Lot 5 | `deploy/taches` (#1048) | Voir lot 5 |
| H03 | Lot 5 | `docs/HEBERGEMENT_SERVEUR_MAISON.md` (#1045, #1052, #1053) | Bascule : lot 5 |
| H04 | Fait | `docs/AUDIT_SERVEUR_MAISON_20261220.md` §8 | — |
| H05 | Lot 5 | `deploy/sonde/sonde.sh` (#1052) | Essai réel sur le serveur |

## Reprise : mission « il ne reste que les cartes et les visuels » (26/12)
Règles : rien dans `main`, rien sur Neon, Vercel, cron-job.org ou le serveur, aucun envoi Discord réel, PR en Draft, nouvelle fonction éteinte. Branche de test : `claude/tout-reuni` (`2191cac2` au départ). Issues de recette « [Recette] » : les bloquantes passent en premier ; commenter la PR et le commit, ne pas fermer. Lots 1 à 4 verts → commenter « PRÊT POUR RÉPÉTITION » sur #1069.

| Lot | Sujet | Branche ou PR | État |
|---|---|---|---|
| 1 | menu validé | #1066 | en cours |
| 2 | défauts connus | #1071, #1074, #1062 et nouvelles | en cours |
| 3 | relecture des 44 lignes | une PR par ligne à compléter | en cours |
| 4 | import des cartes en un dépôt | #1036 | en cours |
| 5 | serveur maison (H03, alerte, guide) | #1045, #1052, #1053 et nouvelles | en cours |
| 6 | qualité | nouvelles PR | en cours |
| 7 | lancement (ALLUMAGES, nouveautés, rôles) | nouvelle PR | en cours |
| 8 | visuels à valider | `claude/visuels` (jamais fusionnée) | après les lots 1 à 7 |
