# Recette V6 : un essai par ligne du cahier

**Une simulation ne met jamais une ligne au vert : seul l'essai sur le vrai site compte.**

## Comment s'en servir

1. Fais les essais sur https://gamenight-zeyfro.vercel.app, connecté avec ton compte. Une ligne = un essai.
2. Vérifie d'abord la partie « Avant ». Si la PR n'est pas fusionnée ou si l'interrupteur est éteint, la page n'existe pas : ce n'est pas un bug.
3. Suis les étapes et compare avec le résultat attendu. Identique : coche. Différent : ne coche pas, prends une capture et envoie-la à Claude avec le numéro de la ligne.
4. Le signe ⚠️ veut dire que l'essai écrit dans la vraie base ou envoie un vrai message. Lis-le avant de cliquer.
5. Les textes entre « » sont ceux de l'écran. Les adresses comme `/profil` se collent après l'adresse du site.

**État au 26 décembre 2026.** La base est bloquée jusqu'au 1er janvier et aucune PR n'est fusionnée. Les essais commencent donc après le retour de la base. « Sur main » veut dire que le code est déjà fusionné : il reste à vérifier l'interrupteur dans Vercel. Un interrupteur s'allume avec la valeur `true`, puis un redéploiement. Les écrans V6 demandent toujours `V6_ENABLED` et `NEW_DESIGN_ENABLED`.

**Colonne « Où ».** « déjà simulé dans Docker » : une partie est rejouée automatiquement avec de fausses données, ton essai reste à faire. « à voir sur le vrai site » : la simulation ne prouve rien (vrai Discord, vrai Steam, téléphone, goût visuel, ou ton serveur pour le bloc H). **[à confirmer]** : l'environnement Docker est encore en construction, cette simulation n'est pas encore prouvée.

## Les 44 lignes en un coup d'œil

| Ligne | Mode | Où | PR nécessaire | Interrupteur | Résultat |
|---|---|---|---|---|---|
| E01 Deux compteurs d'XP | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | aucune (sur main) | `PROFILE_CUSTOMIZATION_ENABLED` | ☐ |
| E02 Rangs de la Tour (étages) | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | aucune (sur main) | `TOWER_CHALLENGES_ENABLED` | ☐ |
| E03 Grades GameNight (XP) | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | aucune (sur main) | `V6_ENABLED` + `NEW_DESIGN_ENABLED` | ☐ |
| E04 Affichage Discord des rangs et grades | Sur Discord | à voir sur le vrai site | #1041 | `DISCORD_RANK_ROLES_ENABLED`, `DISCORD_RANK_ROLES_MODE`, `DISCORD_RANK_ROLES_MAP` | ☐ |
| E05 XP dégressive en jouant | En jouant vraiment | [à confirmer] déjà simulé dans Docker | aucune (sur main) | `STEAM_PLAY_XP_ENABLED` | ☐ |
| R01 XP en jouant seul | En jouant vraiment | à voir sur le vrai site | aucune (sur main) | `STEAM_PLAY_XP_ENABLED` | ☐ |
| R02 Partie détectée (Steam) | En jouant vraiment | à voir sur le vrai site | aucune (sur main) | `STEAM_PLAY_XP_ENABLED` | ☐ |
| R03 Partie détectée (vocal Discord) | En jouant vraiment | à voir sur le vrai site | #1057 | `VOICE_PRESENCE_ENABLED` + `VOICE_PARTY_ENABLED` | ☐ |
| R04 Soirée validée = bonus | À deux comptes | [à confirmer] déjà simulé dans Docker | aucune (sur main) | aucun | ☐ |
| R05 Anti-abus | En jouant vraiment | [à confirmer] déjà simulé dans Docker | aucune (sur main) | `STEAM_PLAY_XP_ENABLED` | ☐ |
| R06 Confidentialité | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | aucune (sur main) | `STEAM_PLAY_XP_ENABLED` | ☐ |
| R07 Notifications | Sur Discord | à voir sur le vrai site | aucune (sur main) | `DISCORD_NOTIFS_COMMAND_ENABLED` ; pour l'accueil : `TOWER_ONBOARDING_PANEL_ENABLED` | ☐ |
| R08 Missions | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | aucune (sur main) | `MISSIONS_ENABLED` + `V6_ENABLED` ; coffres : `TCG_ENABLED` | ☐ |
| R09 Affinité entre potes | À deux comptes | [à confirmer] déjà simulé dans Docker | #1062 (après #1049) | `POTE_AFFINITY_ENABLED` ; `FRIEND_CARD_ENABLED` + `POTES_FRIENDS_ENABLED` | ☐ |
| R10 Chatbot GameNight | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | #1046 | `ASSISTANT_ENABLED` + `V6_ENABLED` | ☐ |
| R11 Équipe devient Famille | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | aucune (sur main) | `DISCORD_FAMILLE_COMMAND_ENABLED` pour Discord | ☐ |
| T01 26 jeux, 30 cartes par jeu | Seul, au navigateur (hors périmètre) | à voir sur le vrai site | #1036 pour Minecraft, en tout dernier | `TCG_ENABLED` | ☐ |
| T02 6 raretés | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | aucune (sur main) | `TCG_ENABLED` + `V6_ENABLED` | ☐ |
| T03 Design des cartes | Seul, au navigateur (hors périmètre) | à voir sur le vrai site | aucune | aucun | ☐ |
| T04 Obtenir des cartes | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | #1042, puis #1044 | `TCG_ENABLED` + `V6_ENABLED` | ☐ |
| T05 Doublons | À deux comptes | [à confirmer] déjà simulé dans Docker | #1042, #1044 et #1058 | `TCG_ENABLED` ; échanges : `CARD_TRADES_ENABLED` + `POTES_FRIENDS_ENABLED` | ☐ |
| T06 Usages des cartes | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | aucune (sur main) | `TCG_ENABLED` + `TCG_USAGES_ENABLED` | ☐ |
| T07 Ouverture de booster | Seul, au navigateur | à voir sur le vrai site | #1060 | `TCG_ENABLED` + `BOOSTER_SPECTACLE_ENABLED` | ☐ |
| T08 Cartes sur Discord | Sur Discord | à voir sur le vrai site | aucune (sur main) | `TCG_ENABLED` + `DISCORD_CARTES_COMMAND_ENABLED` ; annonce : `TCG_RARE_PULL_ANNOUNCE_ENABLED` | ☐ |
| T09 Contenu du catalogue | Seul, au navigateur (hors périmètre) | à voir sur le vrai site | aucune | aucun | ☐ |
| V01 Les nouveautés | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | #1037 pour l'annonce Discord | `WHATS_NEW_WINDOW_ENABLED` + `V6_ENABLED` ; annonce : `APP_UPDATE_ANNOUNCE_ENABLED` | ☐ |
| V02 Boîte à idées | À deux comptes | [à confirmer] déjà simulé dans Docker | #1034 | `IDEA_BOX_ENABLED` + `V6_ENABLED` | ☐ |
| V03 Boutique tournante | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | aucune (sur main) | `SHOP_ROTATION_ENABLED` + `V6_ENABLED` | ☐ |
| V04 Cabine d'essayage | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | aucune (sur main) | `PROFILE_CUSTOMIZATION_ENABLED` + `V6_ENABLED` | ☐ |
| V05 Cosmétiques de profil | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | #1061 | `PROFILE_HIGHLIGHTS_ENABLED` + `V6_ENABLED` | ☐ |
| V06 Thèmes de l'app | Seul, au navigateur | à voir sur le vrai site | #1060 | `APP_THEMES_ENABLED` + `NEW_DESIGN_ENABLED` | ☐ |
| V07 Récompenses de la Tour | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | #1049 | `TOWER_COSMETICS_ENABLED` + `PROFILE_CUSTOMIZATION_ENABLED` + `TOWER_CHALLENGES_ENABLED` + `NOTIFICATION_EXECUTOR_ENABLED` | ☐ |
| V08 Grades XP qui ouvrent la boutique | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | #1054 (après #1049) | `GRADE_SHELVES_ENABLED` + `PROFILE_CUSTOMIZATION_ENABLED` | ☐ |
| V09 Progression plus rapide | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | aucune (sur main) | `V6_ENABLED` + `NEW_DESIGN_ENABLED` | ☐ |
| S01 Pass de saison gratuit | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | #1049 pour les objets de la saison 1 | `SEASON_PASS_ENABLED` + `V6_ENABLED` | ☐ |
| S02 Guerre des factions | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | #1047 (et #1048 si tout tourne sur le serveur maison) | `FACTION_WAR_ENABLED` + `V6_ENABLED` | ☐ |
| S03 Wrapped annuel | Seul, au navigateur | [à confirmer] déjà simulé dans Docker | aucune (sur main) | `YEAR_RECAP_ENABLED` + `V6_ENABLED` | ☐ |
| J01 Onglet Jeux | À deux comptes | [à confirmer] déjà simulé dans Docker | #1055 | `MINI_GAMES_ENABLED` ; duel : `TCG_ENABLED` | ☐ |
| J02 Achats en argent réel | Seul, au navigateur (hors périmètre) | à voir sur le vrai site | aucune, rien n'est codé | aucun | ☐ |
| H01 Revue serveur maison | Sur le serveur | à voir sur le vrai site | #1052 et #1053 | aucun | ☐ |
| H02 Tâches automatiques optimisées | Sur le serveur | à voir sur le vrai site | #1048 (après #1041, #1043 et #1047) | `TACHES_SERVEUR_ENABLED` | ☐ |
| H03 Configuration du serveur maison | Sur le serveur | à voir sur le vrai site | #1045, #1052 et #1053 | `READ_ONLY_MODE` (sur Vercel) | ☐ |
| H04 Audit rétroactif | Sur le serveur | [à confirmer] déjà simulé dans Docker | audit sur main ; #1052 et #1053 pour l'essai | aucun | ☐ |
| H05 Alerte Telegram en cas de panne | Sur le serveur | à voir sur le vrai site | #1052 et #1053 | aucun (réglages dans le fichier `/opt/gn/sonde.env`) | ☐ |

## Ordre de passage conseillé

Regroupe les interrupteurs d'une étape dans un seul redéploiement. Passe à l'étape suivante quand tout est coché.

**Avant tout.** La base répond de nouveau, et tu as un deuxième compte Discord membre du serveur.

| Étape | Ce qu'il faut | Essais à faire d'un coup |
|---|---|---|
| 1. Déjà en ligne, seul | Interrupteurs des lignes « sur main » vérifiés dans Vercel | E03 et V09 ensemble, E01, E02, V04, V03, R06, R11, R08, S03 |
| 2. Lancer une vraie partie | `STEAM_PLAY_XP_ENABLED` | R01 et R02 ensemble avec un pote. Un autre jour, plus long : E05 et R05 |
| 3. Discord, sans rien envoyer aux autres | Commandes enregistrées | R07, et la partie Discord de R11 |
| 4. Deux comptes, une soirée | Groupe prévenu | R04 |
| 5. Après la fusion des PR sans carte | PR et interrupteurs de chaque ligne | Seul : V06, V05, V07, V08, S01, S02, R10. À deux : R09, V02, quiz de J01 |
| 6. Après le premier import de cartes | T01, T03 et T09 validés pour un jeu, `TCG_ENABLED` | Seul : T02, T04, T07, T06. À deux : T05, duel de J01. Discord : T08 |
| 7. Rôles et annonce | Rôles créés par toi, tout le reste au vert | E04 en mode essai, puis réel. V01 en dernier, car elle présente ce qui est allumé |
| 8. Vocal | Le programme du vocal tourne | R03, pendant une vraie soirée |
| 9. Serveur maison | docs/GUIDE_JOUR_J.md | Répétition : H05, H04, H01. Jour J : H03, H02 |
| 10. Tout à la fin | Ta décision | J02 et les cartes Sommet |

Pour gagner du temps : le vote de R04 fait souvent avancer une mission (R08), le pass (S01) et la guerre (S02). Regarde ces trois pages juste après.

## Bloc E : XP, rangs et grades

### E01. Deux compteurs d'XP

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (un achat, puis solde et niveau relus)

**Avant :** PR : aucune (sur main). Interrupteur : `PROFILE_CUSTOMIZATION_ENABLED`. Avoir de quoi payer le plus petit objet de la boutique. Pas encore acheté cet objet.

1. Ouvre `/profil`. Note ton niveau et l'XP qui reste avant le suivant.
2. Ouvre `/profil/boutique`. Note ton solde, écrit après le nombre : « à dépenser ».
3. Choisis l'objet le moins cher, puis le bouton qui commence par « Acheter ». Lis la fenêtre, puis « Confirmer ».
4. Retourne sur `/profil`.

**Résultat attendu :** Le solde a baissé du prix exact. Le niveau et l'XP avant le suivant n'ont pas bougé.

**⚠️ Vraies données ou vrais messages :** L'achat est vrai et définitif. Pour ne rien dépenser, arrête-toi à « Annuler » : la fenêtre annonce déjà le solde restant et « Ton niveau ne change pas. »

- [ ] E01 vérifié

### E02. Rangs de la Tour (étages)

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (des joueurs à différents étages et leur rang)

**Avant :** PR : aucune (sur main). Interrupteur : `TOWER_CHALLENGES_ENABLED`. Connaître le nombre d'étages d'un pote. Ton propre compte affiche toujours King of the Tower : il ne prouve pas les autres rangs.

1. Ouvre `/tower` et lis « Ton grade Tower : ».
2. Ouvre `/potes`, puis la fiche d'un pote qui a gagné des étages.
3. Compare son rang avec ses étages : Régulier 0, Ranker 15, High Ranker 50, Irrégulier 100, Examinateur 175, Gardien 275, Grande Famille 400.

**Résultat attendu :** Toi : King of the Tower. Ton pote : le rang qui correspond à ses étages. À 50 étages ou plus, High Ranker demande aussi 5 défis réussis dans la saison.

**À savoir :** Les rangs que personne n'a encore atteints ne se verront pas. C'est normal.

- [ ] E02 vérifié

### E03. Grades GameNight (XP)

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (des joueurs à différents niveaux et leur grade)

**Avant :** PR : aucune (sur main). Interrupteur : `V6_ENABLED` + `NEW_DESIGN_ENABLED`.

1. Ouvre `/profil`.
2. Cherche le cadre « Ta montée dans la Tour ».
3. Compare ton niveau et ton grade.

**Résultat attendu :** Six grades dans cet ordre : Bronze 1, Argent 4, Or 10, Platine 20, Diamant 35, Légende 60. Le tien est celui de ton niveau.

- [ ] E03 vérifié

### E04. Affichage Discord des rangs et grades

**Mode :** Sur Discord

**Où :** à voir sur le vrai site (vrais rôles et vraies couleurs Discord)

**Avant :** PR : #1041. Interrupteur : `DISCORD_RANK_ROLES_ENABLED`, `DISCORD_RANK_ROLES_MODE`, `DISCORD_RANK_ROLES_MAP`. Tu as validé les rôles, tu les as créés sur Discord, et Claude a rempli la liste (docs/ROLES_DISCORD_E04.md). Commence avec le mode `essai`.

1. Ouvre `/admin/roles-discord`. Vérifie la phrase « Mode essai : rien n’est écrit sur Discord. »
2. Clique sur « Aperçu des changements ». Lis qui reçoit quoi.
3. Si tout est juste, fais passer le mode à `execute` dans Vercel et redéploie.
4. Refais l'aperçu, puis « Appliquer ce lot ». Regarde la liste des membres sur Discord.

**Résultat attendu :** Le rang de la Tour range le membre dans la liste. Le grade colore son pseudo. L'aperçu refait ensuite ne propose plus rien pour ces membres.

**⚠️ Vraies données ou vrais messages :** Le mode `execute` change de vrais rôles sur Discord, par lots de 25 membres. Le mode `essai` n'écrit rien.

**À savoir :** Avec le redéploiement, compte plus d'une minute. La version courte s'arrête à l'étape 2. King of the Tower reste ton rôle personnel : GameNight n'y touche jamais.

- [ ] E04 vérifié

### E05. XP dégressive en jouant

**Mode :** En jouant vraiment

**Où :** [à confirmer] déjà simulé dans Docker (une longue journée de jeu avec un faux Steam)

**Avant :** PR : aucune (sur main). Interrupteur : `STEAM_PLAY_XP_ENABLED`. Steam lié, et partage de l'activité activé (voir R06).

1. Ouvre `/profil/parametres` et cherche « Partager mon activité Steam ».
2. Lis la règle : « les 3 suivantes à 50 % ».
3. Le jour d'une longue partie, note ton XP avant et le lendemain.

**Résultat attendu :** Version courte : la règle est affichée. Version complète : 20 XP pour chacune des 3 premières heures, 10 XP pour la 4e, la 5e et la 6e, puis rien. Jamais plus de 90 XP par jour, hors bonus de partie à plusieurs.

**⚠️ Vraies données ou vrais messages :** La version complète te donne de la vraie XP.

**À savoir :** Impossible en une minute. Il faut plus de 6 h de jeu dans la même journée, sur au moins deux jeux (un même jeu sans pause est coupé à 4 h).

- [ ] E05 vérifié

## Bloc R : REATSU

### R01. XP en jouant seul

**Mode :** En jouant vraiment

**Où :** à voir sur le vrai site (vrai Steam)

**Avant :** PR : aucune (sur main). Interrupteur : `STEAM_PLAY_XP_ENABLED`. Steam lié, détails des jeux publics chez Steam, partage activé (R06). La tâche automatique Steam doit tourner.

1. Note ton XP sur `/profil`.
2. Joue plus d'une heure à un jeu Steam, puis ferme-le.
3. Attends 15 à 30 minutes et rouvre `/profil`.

**Résultat attendu :** 20 XP en plus par heure complète. La ligne « a gagné de l'XP en jouant sur Steam » apparaît dans l'activité récente.

**⚠️ Vraies données ou vrais messages :** Vraie XP, et parfois un vrai booster si le jeu de cartes est allumé.

**À savoir :** Compte environ 1 h 30. Il n'y a pas de version d'une minute. Ne teste pas entre 2 h et 8 h : la tâche Steam est prévue en pause.

- [ ] R01 vérifié

### R02. Partie détectée (Steam)

**Mode :** En jouant vraiment

**Où :** à voir sur le vrai site (vrai Steam, à deux)

**Avant :** PR : aucune (sur main). Interrupteur : `STEAM_PLAY_XP_ENABLED`. Toi et un pote du même serveur, tous les deux avec Steam lié et le partage activé (R06).

1. Notez votre XP à tous les deux.
2. Lancez le même jeu Steam au même moment.
3. Jouez au moins 30 minutes, puis rouvrez `/profil`.

**Résultat attendu :** 10 XP de plus chacun, en plus de l'XP de jeu (R01).

**⚠️ Vraies données ou vrais messages :** Vraie XP pour deux personnes. Deux bonus par jour au plus.

**À savoir :** Compte 30 à 45 minutes. Si le bonus manque, vérifie d'abord que le jeu lancé est bien le même.

- [ ] R02 vérifié

### R03. Partie détectée (vocal Discord)

**Mode :** En jouant vraiment

**Où :** à voir sur le vrai site (vrai salon vocal Discord)

**Avant :** PR : #1057. Interrupteur : `VOICE_PRESENCE_ENABLED` + `VOICE_PARTY_ENABLED`. Le programme qui écoute les salons vocaux doit tourner. Il n'a jamais été essayé en vrai. Une soirée prévue maintenant, avec deux invités.

1. Chacun ouvre la page de la soirée et clique sur « J'accepte le suivi de ma présence vocale ».
2. Entrez tous les deux dans le salon vocal de la soirée. Restez plus de 15 minutes.
3. Quittez le salon et rechargez la page.

**Résultat attendu :** Sous « Parties détectées en vocal », une ligne avec l'heure, la durée et les joueurs.

**⚠️ Vraies données ou vrais messages :** Enregistre de vraies durées de présence. Pour les effacer : « Retirer mon consentement et supprimer mes durées ».

**À savoir :** Compte 20 minutes. Version courte : la page affiche « Présence vocale Discord » et le bouton d'accord. Cette partie ne donne aucune XP, c'est voulu.

- [ ] R03 vérifié

### R04. Soirée validée = bonus

**Mode :** À deux comptes

**Où :** [à confirmer] déjà simulé dans Docker (une soirée votée par deux joueurs et son bonus)

**Avant :** PR : aucune (sur main). Interrupteur : aucun. Deux comptes membres du serveur. Note l'XP des deux.

1. Compte 1 : ouvre `/sessions`, mets une date, une heure et invite seulement le compte 2. Clique sur « Créer la soirée ».
2. Compte 1 : ajoute un jeu avec « Proposer un jeu ».
3. Les deux comptes ouvrent la soirée et votent pour ce jeu : « Voter ».
4. Compte 1 : « Clôturer le vote maintenant ». Les deux regardent leur XP.

**Résultat attendu :** Bonus de 60 XP pour l'invité, 90 XP pour l'organisateur, en plus des XP habituelles de vote et de participation. Ligne « a eu le bonus d'une soirée validée ».

**⚠️ Vraies données ou vrais messages :** Vraie soirée, vrais messages Discord et vrais messages privés. Choisis une soirée réservée à ton deuxième compte et préviens le groupe. Ensuite, le bouton « Annuler » de la soirée l'arrête, avec un nouveau changement visible sur Discord.

**À savoir :** Deux à trois minutes. Le bonus tombe quand le jeu est choisi, pas quand la soirée a été jouée. Il est limité à 3 par jour.

- [ ] R04 vérifié

### R05. Anti-abus

**Mode :** En jouant vraiment

**Où :** [à confirmer] déjà simulé dans Docker (un jeu laissé ouvert trop longtemps, avec un faux Steam)

**Avant :** PR : aucune (sur main). Interrupteur : `STEAM_PLAY_XP_ENABLED`. R01 déjà réussi.

1. Note ton XP.
2. Laisse le même jeu ouvert plus de 5 heures d'affilée.
3. Ferme le jeu, attends 30 minutes, regarde ton XP.

**Résultat attendu :** Jamais plus de 4 heures payées pour ce jeu laissé ouvert, soit 70 XP au plus.

**⚠️ Vraies données ou vrais messages :** Vraie XP.

**À savoir :** Impossible en une minute. À savoir : GameNight ne peut pas voir que tu ne touches pas au jeu. Les 4 premières heures sont donc payées. À toi de dire si cela suffit.

- [ ] R05 vérifié

### R06. Confidentialité

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (le partage allumé puis éteint, avec un faux Steam)

**Avant :** PR : aucune (sur main). Interrupteur : `STEAM_PLAY_XP_ENABLED`. Steam lié.

1. Ouvre `/profil/parametres` et cherche le bloc Steam.
2. Clique sur « Partager mon activité Steam ». Le texte doit commencer par « Activé : ton activité Steam est partagée ».
3. Clique sur « Ne plus partager mon activité Steam ».

**Résultat attendu :** Le bouton revient à « Partager mon activité Steam ». Pour un nouveau compte, le partage est éteint au départ.

**⚠️ Vraies données ou vrais messages :** Change ton vrai réglage. Remets-le comme tu le veux à la fin.

- [ ] R06 vérifié

### R07. Notifications

**Mode :** Sur Discord

**Où :** à voir sur le vrai site (vraie commande Discord)

**Avant :** PR : aucune (sur main). Interrupteur : `DISCORD_NOTIFS_COMMAND_ENABLED` ; pour l'accueil : `TOWER_ONBOARDING_PANEL_ENABLED`. La commande doit être enregistrée auprès de Discord (page `/admin/discord-commands`, avec Claude).

1. Sur Discord, tape `/notifs`.
2. Clique sur « Soirées » pour changer le réglage, puis remets-le.
3. Va dans le salon d'accueil et cherche le bouton « Régler mes notifications ».

**Résultat attendu :** Une réponse visible par toi seul, avec tes réglages. Après un clic : « Réglage enregistré. » Le bouton d'accueil ouvre les mêmes réglages.

**⚠️ Vraies données ou vrais messages :** Change tes vrais réglages. Aucun message n'est envoyé aux autres.

- [ ] R07 vérifié

### R08. Missions

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (missions, coffres et passage au lendemain)

**Avant :** PR : aucune (sur main). Interrupteur : `MISSIONS_ENABLED` + `V6_ENABLED` ; coffres : `TCG_ENABLED`.

1. Ouvre `/missions`.
2. Compte les missions sous « Aujourd’hui », puis regarde « Cette semaine ».
3. Fais la mission la plus rapide (souvent un vote), puis reviens.

**Résultat attendu :** 3 missions du jour, un coffre du jour, des missions de la semaine et un coffre de la semaine. La mission faite avance.

**⚠️ Vraies données ou vrais messages :** Faire une mission donne de vraies récompenses. « Ouvrir le coffre » ajoute de vrais boosters.

**À savoir :** Pour voir qu'une mission ratée ne punit pas, reviens le lendemain : de nouvelles missions, rien de perdu.

- [ ] R08 vérifié

### R09. Affinité entre potes

**Mode :** À deux comptes

**Où :** [à confirmer] déjà simulé dans Docker (deux amis, leurs jeux en commun et leur carte)

**Avant :** PR : #1062 (après #1049). Interrupteur : `POTE_AFFINITY_ENABLED` ; `FRIEND_CARD_ENABLED` + `POTES_FRIENDS_ENABLED`. Deux comptes, chacun avec des jeux dans sa bibliothèque.

1. Compte 1 : demande le compte 2 en ami depuis `/potes`. Compte 2 : « Accepter ».
2. Chacun ouvre la fiche de l'autre depuis `/potes`.
3. Regarde « Affinité entre potes », puis la carte d'amitié en dessous.

**Résultat attendu :** Un pourcentage et la liste des jeux en commun, identiques des deux côtés. La carte d'amitié montre le palier, au départ « Nouvelle rencontre ».

**⚠️ Vraies données ou vrais messages :** Crée une vraie amitié. Tu peux la retirer ensuite.

**À savoir :** Les paliers suivants demandent 3, 10 et 25 soirées ensemble. Les cosmétiques en duo sont des titres.

- [ ] R09 vérifié

### R10. Chatbot GameNight

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (une question puis un brouillon, sans création)

**Avant :** PR : #1046. Interrupteur : `ASSISTANT_ENABLED` + `V6_ENABLED`.

1. Ouvre `/assistant`.
2. Clique sur « À quoi on joue ce soir ? » et lis la réponse.
3. Clique sur « Soirée vendredi 21h ». Vérifie le brouillon, mais ne clique pas sur « Créer la soirée ».

**Résultat attendu :** Une réponse en français, puis un brouillon pour vendredi à 21 h. Rien n'est créé tant que tu ne cliques pas.

**⚠️ Vraies données ou vrais messages :** « Créer la soirée » crée une vraie soirée et prévient de vraies personnes.

**À savoir :** Sur Discord ensuite : tape `/assistant` une fois la commande enregistrée (avec Claude). La réponse n'est visible que par toi. C'est un guide par mots-clés, pas une intelligence artificielle.

- [ ] R10 vérifié

### R11. Équipe devient Famille

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (les textes des pages, pas la commande Discord)

**Avant :** PR : aucune (sur main). Interrupteur : `DISCORD_FAMILLE_COMMAND_ENABLED` pour Discord.

1. Ouvre `/equipes` et lis le titre.
2. Ouvre `/profil/defis` et `/tower/palmares`. Cherche le mot équipe.
3. Sur Discord, tape `/famille`.

**Résultat attendu :** Le site dit « Familles et aventures » et « Créer ma famille ». Discord répond avec le mot famille.

**À savoir :** Quatre restes sont déjà connus : l'adresse `/equipes`, l'ancienne commande `/equipe` gardée exprès, la phrase « classement des équipes » sur `/profil/defis`, et le nom du salon Discord de recrutement. Pour un tournoi, le mot équipe est normal. Coche si tu acceptes ces restes.

- [ ] R11 vérifié

## Bloc T : jeu de cartes

### T01. 26 jeux, 30 cartes par jeu

**Mode :** Seul, au navigateur

**Où :** à voir sur le vrai site (tes vraies cartes)

**Hors périmètre.** Ce n'est pas un essai du site. C'est toi qui fournis les cartes.

**Avant :** PR : #1036 pour Minecraft, en tout dernier. Interrupteur : `TCG_ENABLED`.

1. Tu livres une planche de 30 cartes par jeu, jeu par jeu.
2. Pour chaque planche, tu comptes 14 communes, 8 rares, 4 épiques, 3 légendaires et 1 mythique.
3. Après chaque import, tu ouvres `/cartes/album` et tu cherches le jeu.

**Résultat attendu :** Le jeu est là, avec 30 cartes. La ligne passe au vert quand les 26 jeux y sont.

**⚠️ Vraies données ou vrais messages :** L'import écrit dans la vraie base. Il se fait avec Claude, jamais seul.

- [ ] T01 vérifié

### T02. 6 raretés

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (l'affichage des chances)

**Avant :** PR : aucune (sur main). Interrupteur : `TCG_ENABLED` + `V6_ENABLED`.

1. Ouvre `/cartes`.
2. Cherche « Tes chances, par carte ».
3. Lis la liste de haut en bas.

**Résultat attendu :** Six lignes : Commune 69,7 %, Rare 22 %, Épique 6 %, Légendaire 2 %, Mythique 0,2 %, Sommet 0,1 %. Chaque rareté a sa couleur.

**À savoir :** Les effets sur de vraies cartes se verront après l'import. Les cartes Sommet ne sont pas une ligne du cahier : tu les fais toi-même, à la toute fin. Rien à essayer d'ici là.

- [ ] T02 vérifié

### T03. Design des cartes

**Mode :** Seul, au navigateur

**Où :** à voir sur le vrai site (ton goût visuel)

**Hors périmètre.** Ce n'est pas un essai du site. C'est ton œil qui décide.

**Avant :** PR : aucune. Interrupteur : aucun.

1. Tu livres les images, une planche par jeu.
2. Tu vérifies chaque carte : nom drôle, petite citation, nom du jeu discret, cadre selon la rareté, numéro.
3. Tu écris à Claude que la planche est validée.

**Résultat attendu :** Une validation écrite par jeu. Après l'import, tu regardes 2 ou 3 cartes dans `/cartes/album`, sur téléphone et sur ordinateur.

- [ ] T03 vérifié

### T04. Obtenir des cartes

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (achat et ouverture avec de fausses cartes)

**Avant :** PR : #1042, puis #1044. Interrupteur : `TCG_ENABLED` + `V6_ENABLED`. Au moins un jeu de cartes importé, sinon le bouton reste bloqué et dit « Les cartes arrivent bientôt ». Au moins 150 XP de solde.

1. Ouvre `/cartes` et note tes boosters et ton solde.
2. Clique sur « Acheter un booster », puis sur « Acheter pour 150 XP ».
3. Clique sur « Ouvrir un booster ».
4. Ouvre `/cartes/album`.

**Résultat attendu :** 150 XP en moins, un booster en plus, puis des cartes dans l'album. Le niveau ne baisse pas.

**⚠️ Vraies données ou vrais messages :** Vraie dépense et vraies cartes. Trois achats par jour au plus.

**À savoir :** Le booster gratuit du jour demande d'avoir joué (R01) et celui de soirée se voit avec R04. Les échanges sont dans T05. Les cartes d'exploit et d'étage demandent des cartes exclusives importées et un exploit réussi.

- [ ] T04 vérifié

### T05. Doublons

**Mode :** À deux comptes

**Où :** [à confirmer] déjà simulé dans Docker (recyclage, fabrication et échange entre deux joueurs)

**Avant :** PR : #1042, #1044 et #1058. Interrupteur : `TCG_ENABLED` ; échanges : `CARD_TRADES_ENABLED` + `POTES_FRIENDS_ENABLED`. Des cartes importées. Deux comptes amis, chacun avec une carte en double.

1. Ouvre `/cartes/atelier`. Dans « Recycler », recycle un seul doublon.
2. Dans « Fabriquer », choisis un jeu et une rareté. Regarde le prix, sans payer si tu veux garder tes fragments.
3. Ouvre `/cartes/echanges`. Compte 1 : « Proposer », puis « Envoyer l’offre ».
4. Compte 2 : ouvre la même page, puis « Accepter ».

**Résultat attendu :** Le recyclage donne 1, 5, 20 ou 100 fragments selon la rareté. Fabriquer coûte 10 fois plus. Après l'échange, chaque carte a changé de compte.

**⚠️ Vraies données ou vrais messages :** Recyclage, fabrication et échange sont définitifs. Utilise des cartes communes.

**À savoir :** Compte 3 minutes.

- [ ] T05 vérifié

### T06. Usages des cartes

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (vitrine et boost avec de fausses cartes)

**Avant :** PR : aucune (sur main). Interrupteur : `TCG_ENABLED` + `TCG_USAGES_ENABLED`. Au moins une carte. Un doublon ou plus pour le boost.

1. Ouvre `/cartes/album`.
2. Ouvre `/cartes/atelier`, puis « Ma vitrine ». Clique sur « Ajouter une carte », puis « Enregistrer la vitrine ».
3. Dans « Boost d’XP », lis ce que chaque boost demande.
4. Ouvre `/profil`.

**Résultat attendu :** « Vitrine enregistrée. », puis la carte visible sur ton profil. Le boost annonce sa force et sa durée.

**⚠️ Vraies données ou vrais messages :** La vitrine est vue par les autres. « Activer le boost » consomme de vraies cartes : ne clique que si tu le veux.

- [ ] T06 vérifié

### T07. Ouverture de booster

**Mode :** Seul, au navigateur

**Où :** à voir sur le vrai site (son, vibrations et vrai téléphone)

**Avant :** PR : #1060. Interrupteur : `TCG_ENABLED` + `BOOSTER_SPECTACLE_ENABLED`. Un booster fermé et des cartes importées.

1. Ouvre `/cartes`. Repère les réglages « Animation », « Sons » et « Secousses ».
2. Clique sur « Ouvrir un booster » et regarde.
3. Coupe « Animation ». Ouvre un autre booster si tu en as un.

**Résultat attendu :** La première ouverture est animée, avec « Passer » pour aller plus vite. La deuxième montre les cartes tout de suite.

**⚠️ Vraies données ou vrais messages :** Chaque ouverture consomme un vrai booster.

**À savoir :** À refaire sur ton téléphone, avec le son : jamais écouté ni essayé sur un vrai téléphone.

- [ ] T07 vérifié

### T08. Cartes sur Discord

**Mode :** Sur Discord

**Où :** à voir sur le vrai site (vraie commande et vrai salon Discord)

**Avant :** PR : aucune (sur main). Interrupteur : `TCG_ENABLED` + `DISCORD_CARTES_COMMAND_ENABLED` ; annonce : `TCG_RARE_PULL_ANNOUNCE_ENABLED`. Commande enregistrée auprès de Discord (avec Claude).

1. Sur Discord, tape `/cartes`.
2. Ouvre la page `/cartes` du site.
3. Compare le nombre de boosters et de cartes.

**Résultat attendu :** Une réponse visible par toi seul, avec tes boosters et ton album. Les nombres sont les mêmes que sur le site.

**⚠️ Vraies données ou vrais messages :** La commande n'envoie rien aux autres. L'annonce d'une carte Mythique ou Sommet part dans un vrai salon.

**À savoir :** L'annonce ne se force pas : 0,2 % et 0,1 % de chance par carte. On cochera cette partie le jour où un joueur en tirera une.

- [ ] T08 vérifié

### T09. Contenu du catalogue

**Mode :** Seul, au navigateur

**Où :** à voir sur le vrai site (ta relecture)

**Hors périmètre.** Ce n'est pas un essai du site. Le texte des cartes est préparé hors du code.

**Avant :** PR : aucune. Interrupteur : aucun.

1. Tu relis la liste des cartes d'un jeu : noms, citations, raretés.
2. Tu corriges ce qui ne te plaît pas.
3. Tu écris à Claude que la liste est validée.

**Résultat attendu :** Une liste validée par jeu, 26 au total. Elle doit correspondre aux images de T03.

- [ ] T09 vérifié

## Bloc V : vitrine et cosmétiques

### V01. Les nouveautés

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (la fenêtre et sa fermeture, pas le message Discord)

**Avant :** PR : #1037 pour l'annonce Discord. Interrupteur : `WHATS_NEW_WINDOW_ENABLED` + `V6_ENABLED` ; annonce : `APP_UPDATE_ANNOUNCE_ENABLED`. La date de la mise à jour doit être réglée dans le code le jour de l'allumage (Claude s'en charge).

1. Ouvre l'accueil. La fenêtre « Les nouveautés » s'affiche.
2. Lis les cartes, puis clique sur « C’est noté ».
3. Recharge la page. Puis ouvre le menu « Plus », et « Les nouveautés ».
4. Ouvre `/admin/nouveautes` et lis « Aperçu du message ».

**Résultat attendu :** La fenêtre est datée, ne revient pas toute seule, et se rouvre par le menu. Elle ne présente que ce qui est allumé.

**⚠️ Vraies données ou vrais messages :** Sur la page d'admin, « Annoncer » puis « Oui, annoncer » envoie un vrai message dans le salon des soirées. Une seule fois par mise à jour. Ne clique que le jour voulu.

- [ ] V01 vérifié

### V02. Boîte à idées

**Mode :** À deux comptes

**Où :** [à confirmer] déjà simulé dans Docker (une idée, un soutien, puis la suppression)

**Avant :** PR : #1034. Interrupteur : `IDEA_BOX_ENABLED` + `V6_ENABLED`.

1. Compte 1 : ouvre `/idees`, clique sur « Proposer une idée », écris une phrase, puis « Envoyer mon idée ».
2. Compte 2 : ouvre `/idees`, trouve l'idée, clique sur « Soutenir ».
3. Trie par « Les plus soutenues ».
4. Compte 1 : supprime l'idée d'essai.

**Résultat attendu :** Le compte 1 ne peut pas soutenir sa propre idée. Le nombre de soutiens monte d'un, et l'idée remonte dans la liste.

**⚠️ Vraies données ou vrais messages :** L'idée est visible par tout le serveur tant qu'elle n'est pas supprimée.

- [ ] V02 vérifié

### V03. Boutique tournante

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (le changement du lundi avec une date simulée)

**Avant :** PR : aucune (sur main). Interrupteur : `SHOP_ROTATION_ENABLED` + `V6_ENABLED`.

1. Ouvre `/profil/boutique`.
2. Regarde le compte à rebours, puis le filtre « Cette semaine ».
3. Ouvre « Semaine prochaine ».

**Résultat attendu :** Un compte à rebours jusqu'à lundi, une sélection de la semaine, et un aperçu de la suivante.

**À savoir :** Pour prouver le changement, note la sélection le dimanche et reviens le lundi. Une carte seule n'est vendue que comme carte de la semaine, et seulement si des cartes sont importées.

- [ ] V03 vérifié

### V04. Cabine d'essayage

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (un essayage sans achat, rien d'enregistré)

**Avant :** PR : aucune (sur main). Interrupteur : `PROFILE_CUSTOMIZATION_ENABLED` + `V6_ENABLED`.

1. Ouvre `/profil/boutique`.
2. Clique sur un objet que tu n'as pas. Regarde le cadre « Essayage ».
3. Clique sur « Annuler l’essai », puis ouvre `/profil`.

**Résultat attendu :** L'objet se voit sur ton aperçu, avant tout achat. Ton solde et ton vrai profil n'ont pas changé.

- [ ] V04 vérifié

### V05. Cosmétiques de profil

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (statut et badges en vedette)

**Avant :** PR : #1061. Interrupteur : `PROFILE_HIGHLIGHTS_ENABLED` + `V6_ENABLED`.

1. Ouvre `/profil`. Dans « Statut du moment », écris quelques mots, puis « Enregistrer ».
2. Ouvre l'onglet « Récompenses » et cherche « Salle des trophées ».
3. Si tu as un badge : « Choisir les badges en vedette », puis « Mettre en avant ».
4. Reviens au statut et clique sur « Effacer ».

**Résultat attendu :** Le statut s'affiche sous ton nom, puis disparaît. Les trophées sont rangés, le badge choisi est en vedette.

**⚠️ Vraies données ou vrais messages :** Le statut est vu par ceux qui voient ta fiche.

**À savoir :** Les cadres holographiques et les bannières animées du cahier ont été écartés par décision. Ne les cherche pas.

- [ ] V05 vérifié

### V06. Thèmes de l'app

**Mode :** Seul, au navigateur

**Où :** à voir sur le vrai site (ton goût visuel, sur tes appareils)

**Avant :** PR : #1060. Interrupteur : `APP_THEMES_ENABLED` + `NEW_DESIGN_ENABLED`.

1. Ouvre `/apparence`. Passe de « Sombre » à « Clair », et choisis une couleur.
2. Dans « Pack de thème », choisis « Océan ».
3. Dans « Barre d’XP », choisis « Rayures ».
4. Dans « Animation de victoire », choisis « Pluie d’étoiles », puis « Essayer ».

**Résultat attendu :** Chaque choix change l'écran tout de suite. L'animation se joue. « Couper les sons » la rend muette.

**À savoir :** Le choix reste sur cet appareil seulement. Si ton appareil réduit les animations, rien ne bouge : c'est voulu.

- [ ] V06 vérifié

### V07. Récompenses de la Tour

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (les objets donnés aux étages atteints)

**Avant :** PR : #1049. Interrupteur : `TOWER_COSMETICS_ENABLED` + `PROFILE_CUSTOMIZATION_ENABLED` + `TOWER_CHALLENGES_ENABLED` + `NOTIFICATION_EXECUTOR_ENABLED`. Avoir déjà gagné au moins 10 étages. Attendre un passage de la tâche automatique après l'allumage.

1. Ouvre `/profil/boutique` et le filtre « À moi ».
2. Cherche les objets de la Tour, par exemple « Étages de la Tour » (10 étages) ou « Lucioles » (20 étages).
3. Clique sur l'un d'eux, puis « Porter ».

**Résultat attendu :** Un objet gagné par tranche de 10 étages déjà atteinte. Aucun prix à payer.

**⚠️ Vraies données ou vrais messages :** Porter l'objet change ton vrai profil. « Retirer » l'enlève.

**À savoir :** Sans 10 étages, tu ne verras que les objets fermés. Les objets vont de l'étage 10 à l'étage 100. Rien au-delà.

- [ ] V07 vérifié

### V08. Grades XP qui ouvrent la boutique

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (un achat refusé dans un rayon fermé)

**Avant :** PR : #1054 (après #1049). Interrupteur : `GRADE_SHELVES_ENABLED` + `PROFILE_CUSTOMIZATION_ENABLED`. Un compte sous le niveau 20, sinon tout est déjà ouvert.

1. Ouvre `/profil/boutique` avec ce compte.
2. Ouvre un onglet avec un cadenas.
3. Clique sur un objet de ce rayon.

**Résultat attendu :** « Rayon fermé. » et le grade demandé. Aucun achat possible, aucune XP perdue.

**À savoir :** Bronze ouvre titres et couleurs, Argent les auras, Or les polices, effets et entrées, Platine les thèmes. Diamant et Légende n'ouvrent rien de plus : décision du 25/12. Le rôle coloré se vérifie avec E04.

- [ ] V08 vérifié

### V09. Progression plus rapide

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (les seuils affichés)

**Avant :** PR : aucune (sur main). Interrupteur : `V6_ENABLED` + `NEW_DESIGN_ENABLED`.

1. Ouvre `/profil` et le cadre « Ta montée dans la Tour ».
2. Vérifie Argent au niveau 4 et Or au niveau 10.
3. Demande-toi si la montée te semble bonne.

**Résultat attendu :** Les nouveaux seuils sont affichés : 4, 10, 20, 35, 60. Les anciens (11, 26, 51, 76, 100) ont disparu.

**À savoir :** Se fait en même temps que E03. Écris à Claude que tu valides ces valeurs.

- [ ] V09 vérifié

## Bloc S : saisons et social

### S01. Pass de saison gratuit

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (paliers récupérés et fin de saison simulée)

**Avant :** PR : #1049 pour les objets de la saison 1. Interrupteur : `SEASON_PASS_ENABLED` + `V6_ENABLED`.

1. Ouvre `/pass`. Lis le nom de la saison et les jours restants.
2. Vérifie « Gratuit pour tous » et les 30 paliers.
3. Si un palier est prêt, clique sur « Récupérer ».

**Résultat attendu :** Le message commence par « Récupéré : ». Le palier passe à « Récupéré » et ne peut pas être pris deux fois.

**⚠️ Vraies données ou vrais messages :** Tu reçois de vraies récompenses.

**À savoir :** Sans palier prêt, fais d'abord une mission (R08). La fin de saison, le 31 mars, ne peut pas se voir avant.

- [ ] S01 vérifié

### S02. Guerre des factions

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (une guerre d'un mois avec une date simulée)

**Avant :** PR : #1047 (et #1048 si tout tourne sur le serveur maison). Interrupteur : `FACTION_WAR_ENABLED` + `V6_ENABLED`. Les familles ouvertes sur le serveur. La tâche automatique `faction-war` programmée : sans elle, aucune guerre ne démarre.

1. Ouvre `/equipes`, puis le lien « Guerre des factions ».
2. Lis le nom de la guerre et les jours restants.
3. Regarde « Ma contribution » et « Gagner des points ».

**Résultat attendu :** Une guerre en cours, tes points du jour sur 50. Le score est la moyenne des membres qui comptent.

**À savoir :** Pour voir la corde, il faut deux familles avec chacune 2 membres à 50 points : compte plusieurs jours. Le vainqueur se voit au début du mois suivant. Aucune récompense en XP, c'est voulu.

- [ ] S02 vérifié

### S03. Wrapped annuel

**Mode :** Seul, au navigateur

**Où :** [à confirmer] déjà simulé dans Docker (une année de soirées et son bilan)

**Avant :** PR : aucune (sur main). Interrupteur : `YEAR_RECAP_ENABLED` + `V6_ENABLED`.

1. Ouvre `/bilan`. En janvier, choisis 2026 si on te le propose.
2. Fais défiler les cartes, puis clique sur « Le serveur ».
3. Clique sur « Copier le résumé ».

**Résultat attendu :** Ton année, puis celle du serveur. « Résumé copié. Rien n’est envoyé : colle-le où tu veux. »

**À savoir :** Avec trop peu de soirées, la page dit « Pas encore assez de soirées » : c'est normal. Le temps de jeu Steam n'y est pas, faute d'historique.

- [ ] S03 vérifié

## Bloc J : jeux et argent réel

### J01. Onglet Jeux

**Mode :** À deux comptes

**Où :** [à confirmer] déjà simulé dans Docker (le quiz et un duel entre deux joueurs)

**Avant :** PR : #1055. Interrupteur : `MINI_GAMES_ENABLED` ; duel : `TCG_ENABLED`. Pour le duel : deux comptes amis, 3 cartes différentes chacun.

1. Ouvre `/mini-jeux`, puis « Quiz du jour ». Réponds aux 5 questions.
2. Compte 1 : ouvre « Duel de cartes », choisis « Ton adversaire », puis « Lancer le duel ».
3. Les deux comptes choisissent l'ordre de leurs cartes, puis « Valider mon ordre ».

**Résultat attendu :** Le quiz donne ton score et ne se rejoue pas le même jour. Le duel donne le même résultat aux deux comptes. Personne ne perd de carte.

**⚠️ Vraies données ou vrais messages :** Ta réponse au quiz est définitive pour la journée. Aucun message n'est envoyé : préviens l'autre joueur.

**À savoir :** Compte 3 minutes. Sans cartes importées, fais seulement le quiz.

- [ ] J01 vérifié

### J02. Achats en argent réel

**Mode :** Seul, au navigateur

**Où :** à voir sur le vrai site (rien n'est codé)

**Hors périmètre.** Ce n'est pas un essai. Rien ne doit être payant aujourd'hui.

**Avant :** PR : aucune, rien n'est codé. Interrupteur : aucun.

1. Ouvre `/profil/boutique`, `/cartes` et `/pass`.
2. Cherche un prix en euros ou une demande de carte bancaire.
3. Plus tard, à la toute fin, tu décideras si tu veux vendre des cosmétiques, et lesquels.

**Résultat attendu :** Aucun prix en euros nulle part. Seulement de l'XP et des fragments.

- [ ] J02 vérifié

## Bloc H : serveur maison

### H01. Revue serveur maison

**Mode :** Sur le serveur

**Où :** à voir sur le vrai site (puissance de ton vrai serveur)

**Avant :** PR : #1052 et #1053. Interrupteur : aucun. Parties 1 et 2 de docs/GUIDE_JOUR_J.md faites jusqu'à l'étape 31. Application d'essai démarrée.

1. Dans le terminal du serveur, lance la commande de l'étape 32 du guide (mesurer la charge).
2. Attends le tableau.
3. Copie-le à Claude.

**Résultat attendu :** Des statuts `200`, une ligne `total`, aucune erreur. Repère de l'essai local à 20 visiteurs : 0,8 à 1,2 s par page.

**À savoir :** La commande prend une minute, la préparation plusieurs heures. Sans compte connecté, seules les pages publiques sont mesurées. À refaire avant chaque gros ajout.

- [ ] H01 vérifié

### H02. Tâches automatiques optimisées

**Mode :** Sur le serveur

**Où :** à voir sur le vrai site (vrais horaires de ton serveur)

**Avant :** PR : #1048 (après #1041, #1043 et #1047). Interrupteur : `TACHES_SERVEUR_ENABLED`. Jour J fait, étapes 34 à 48 du guide. Les anciennes tâches de cron-job.org sont arrêtées.

1. Lance l'étape 49 : `sudo bash /opt/gn/depot/deploy/taches/minuteurs.sh etat`
2. Lance l'étape 50 : `sudo systemctl start gamenight-tache@reminders.service`
3. Lance l'étape 51 : `sudo journalctl -u gamenight-tache@reminders.service -n 5 --no-pager`

**Résultat attendu :** Une liste d'horaires, puis une ligne `reminders : 200 en … s`.

**⚠️ Vraies données ou vrais messages :** Cette tâche envoie les vrais rappels de soirée qui sont dus. Ne la lance jamais tant que Vercel écrit encore.

**À savoir :** Le lendemain, étape 64 : aucune tâche en échec.

- [ ] H02 vérifié

### H03. Configuration du serveur maison

**Mode :** Sur le serveur

**Où :** à voir sur le vrai site (ton serveur et Cloudflare)

**Avant :** PR : #1045, #1052 et #1053. Interrupteur : `READ_ONLY_MODE` (sur Vercel). Jour J fait. La base du serveur est à jour.

1. Ouvre l'adresse du serveur maison sur ton téléphone, en 4G. Connecte-toi.
2. Ouvre `https://gamenight-zeyfro.vercel.app` dans un autre onglet.
3. Dans le terminal, lance l'étape 61 : `sudo journalctl -u gamenight-sauvegarde.service -n 8 --no-pager`

**Résultat attendu :** Le serveur montre tes soirées et ton profil. Vercel affiche « GameNight est en pause, retour bientôt. » Le terminal affiche `Sauvegarde OK`.

**⚠️ Vraies données ou vrais messages :** La lecture seule sur Vercel met le vrai site en pause pour tout le monde. À faire seulement le jour J.

**À savoir :** La restauration se prouve à l'étape 28 (`RESTAURATION OK`). Le passage automatique vers Vercel en cas de coupure n'est pas dans le guide : cette partie du cahier reste à faire.

- [ ] H03 vérifié

### H04. Audit rétroactif

**Mode :** Sur le serveur

**Où :** [à confirmer] déjà simulé dans Docker (l'application lancée sans Vercel ni Neon)

**Avant :** PR : audit sur main ; #1052 et #1053 pour l'essai. Interrupteur : aucun. Application d'essai démarrée sur le serveur (étape 29 du guide).

1. Dans le terminal, lance l'étape 30 : `sudo docker compose -f /opt/gn/depot/deploy/compose.yaml logs --tail 20 app`
2. Vérifie que le journal dit `Schéma à jour`.
3. Lance l'étape 31 : `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/`

**Résultat attendu :** Aucune ligne `failed to start` dans le journal. La deuxième commande affiche `200`. L'application tourne donc sans Vercel et sans Neon.

**À savoir :** Les images restent stockées chez Vercel. Le détail est dans docs/AUDIT_SERVEUR_MAISON_20261220.md.

- [ ] H04 vérifié

### H05. Alerte Telegram en cas de panne

**Mode :** Sur le serveur

**Où :** à voir sur le vrai site (vrai message Telegram)

**Avant :** PR : #1052 et #1053. Interrupteur : aucun (réglages dans le fichier `/opt/gn/sonde.env`). Étapes 18 et 19 du guide : le robot Telegram et ta conversation sont remplis.

1. Dans le terminal, lance l'étape 20 : `sudo bash /opt/gn/depot/deploy/sonde/sonde.sh essai`
2. Lis la réponse dans le terminal.
3. Regarde ton téléphone.

**Résultat attendu :** Le terminal affiche `Message envoyé.` et le message arrive sur Telegram.

**⚠️ Vraies données ou vrais messages :** Envoie un vrai message Telegram, à toi seul.

**À savoir :** Cette alerte vit sur le serveur. S'il est éteint ou sans internet, elle ne peut rien dire. Il faut en plus le moniteur extérieur de l'étape 63. Pour le prouver : couper le serveur quelques minutes et attendre l'alerte du moniteur.

- [ ] H05 vérifié
