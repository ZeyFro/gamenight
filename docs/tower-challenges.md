# Défis Discord — préparation du lancement

Ce lot est préparé localement à partir des PR #336 (défis solo) et #329 (équipes/ascension). Leur réconciliation n'est pas poussée et les deux PR restent distinctes pour leur revue. Il ne configure aucun serveur, n'applique aucune migration et n'active aucun envoi en Production.

## Parcours préparé
Le handler prépare un panneau dans l’application Discord GameNight avec **Mon défi**, **Ma progression**, **Défi d’équipe**, **Classement** et **Vote saison**, ainsi que les sous-commandes correspondantes. Rien n’est enregistré sur le serveur par cette PR. Un membre actif peut recevoir un défi solo toutes les 12 h et a 48 h pour le réaliser ; le défi d’équipe est attribué une fois par équipe et par jour de Paris, les membres actifs le rejoignent explicitement, et le groupe doit compter au moins deux participants avant le dépôt. La preuve passe par un lien vers son message dans le salon des défis. Le formulaire demande un consentement explicite avant le partage.

Une preuve soumise met en file un seul scrutin : 24 h, un votant distinct minimum (l’auteur et les participants au défi d’équipe exclus), majorité favorable, sans vote pour soi. À l’échéance de 24 h, si aucun votant distinct n’a participé, la preuve reste en attente (`SUBMITTED`) sans refus ni récompense et le vote est prolongé une seule fois de 24 h. Si le quorum est atteint, une égalité ou une majorité défavorable entraîne le refus sans récompense. Après clôture et attribution, une seule intention d'annonce est créée pour le général. Le dépôt, la récompense et leurs intentions d'envoi partagent la même transaction ; un double clic ne double pas les étages. Le plafond est de deux réussites récompensées par membre et par jour de Paris, solo et équipe confondus. En cas de quota plein, la récompense approuvée d'un participant d'équipe reste en attente jusqu'au prochain jour local ; les autres membres éligibles avancent indépendamment.

La clôture automatique réutilise le cron protégé de l'exécuteur de notifications. À chaque passage il prépare aussi, de manière idempotente, les défis quotidiens des équipes actives. Il examine jusqu'à 25 preuves échues, mais conserve celles sans quorum en attente (`SUBMITTED`) sans les solder ni rouvrir de scrutin ; les autres preuves sont tranchées selon leur vote. Les récompenses des participants restent traitées séparément. Un quota quotidien atteint retarde seulement l'attribution de la personne concernée jusqu'au prochain jour local. La cadence externe reste à vérifier au lancement ; aucun déclencheur n'est créé par cette préparation. Les résultats restent consultables dans Discord. Le catalogue de départ, le classement trimestriel et le vote de fin de saison sont codés mais ne sont pas déployés ni activés. La page `/tower` du site GameNight réunit l'ascension XP existante, la progression personnelle des défis, les défis en cours, les saisons et le top 10. Elle sépare les étages personnels reçus des défis de l'ascension XP. La page `/equipes` affiche, uniquement aux membres de chaque équipe, un score égal à la somme de l'XP GameNight de ses membres actifs et le détail classé par membre. Ce score est calculé depuis les stats de communauté existantes ; il n'ajoute aucune XP ni étage et ne modifie pas l'ascension Tower.

## Réutilisation et droits
Réutilisation de l'application Discord, des signatures d'interactions et de la file NotificationEvent/NotificationDelivery de GameNight. Aucun bot supplémentaire. Les publications vérifient à nouveau la communauté active, le consentement et l'appartenance active du participant ; la destination est vérifiée côté Discord par l'exécuteur existant. Aucune mention de rôle ou de membre n'est activée.

Le bot doit déjà disposer de Voir le salon, Envoyer des messages, Intégrer des liens et Lire l'historique dans les espaces retenus. Aucun droit Administrateur ni Gérer les rôles n'est requis par ce lot. La configuration du serveur demeure réservée à Claude conformément à la répartition validée.

## Activation future à valider
1. Revoir puis appliquer séparément la migration additive préparée dans cette PR.
2. Choisir un catalogue et activer la communauté concernée ; aucune autre communauté n'est concernée.
3. Renseigner les identifiants du serveur, du salon des défis et du général dans les variables documentées dans .env.example.
4. Activer les défis puis, séparément, les annonces. L'exécuteur de notifications existant doit lui aussi être activé.
5. Faire une recette privée autorisée avant le lancement de saison.

Les drapeaux sont désactivés par défaut. Aucun paramètre d'authentification Production n'est modifié. La file garantit l'unicité des intentions, pas une garantie absolue de livraison unique lorsque Discord accepte un message mais que sa réponse réseau est perdue.

## Commandes préparées
- `/tower defi` : attribution solo, réponse privée dans le salon des défis.
- `/tower equipe` : choisir une équipe active, voir son défi du jour et rejoindre le groupe de participants.
- `/tower progression` : étage, défis récents et dépôt de preuve par bouton.
- `/tower classement` : classement trimestriel.
- `/tower vote` : scrutin du trimestre achevé, ouvert au premier accès après la clôture.

La commande `/gamenight setup` conserve ses droits d'administration. Le fichier scripts/discord-commands.json ajoute /tower à la même application ; la commande n'est pas enregistrée réellement sur Discord par cette PR. Ne pas installer un autre bot. `/tower-admin importer-equipe` ajoute sans doublon les défis d'équipe de départ, après activation des équipes pour la communauté.


## Administration du catalogue solo (préparée)

La commande séparée `/tower-admin` est réservée à **Gérer le serveur** ; le serveur revérifie cette permission sur le corps d’interaction signé. Elle permet d’ajouter un défi (1 à 20 étages), de parcourir le catalogue avec `/tower-admin defis page:N` (12 défis par page) et de désactiver un défi. La désactivation n’efface ni son historique ni les tentatives déjà attribuées. Les opérations sont limitées à la communauté correspondant au serveur Discord configuré et active ; chaque requête utilise le client SQL isolé de cette communauté.

L’administration du catalogue reste possible pendant que le drapeau global des défis est éteint : cela ne distribue pas de défis et ne change pas le réglage communautaire. La commande doit être enregistrée et la migration appliquée séparément au lancement ; cette PR ne le fait pas. Les défis d’équipe ne sont pas inclus dans ce panneau et restent dépendants du modèle d’équipes existant dans la PR #329.


### Pack de départ

`/tower-admin importer` ajoute une fois les 12 défis solo réutilisables définis dans `src/lib/tower-challenge-starter-catalogue.ts`. `/tower-admin importer-equipe` ajoute le pack coopératif dans `src/lib/tower-team-challenge-starter-catalogue.ts`. Les deux imports sont idempotents : une entrée déjà présente, même volontairement désactivée, n'est ni dupliquée ni réactivée. Les défis demandent des preuves de jeu uniquement ; aucune photo de vie privée, dépense, mention ou action visant à humilier un membre n’est requise. Les imports n'envoient aucun message et ne mettent pas les défis en service.

## Classement saisonnier (préparé)

- `/tower classement` et le bouton **Classement** affichent le top 10 des étages remportés pendant la période Tower courante en heure de Paris. La convention commune est septembre–décembre, janvier–mars et avril–juin ; en juillet–août, le dernier classement reste consultable.
- Le classement est calculé depuis les défis validés et leurs récompenses dans la période : aucun compteur ou modèle supplémentaire n'est créé. Il repart naturellement à zéro à la prochaine fenêtre ; les étages cumulés du profil restent permanents (aucun retrait, remise à zéro générale, changement d'XP ou attribution de rôle).
- Seuls les membres actifs apparaissent. Le top 10 additionne les récompenses des défis solo et des récompenses individuelles d'équipe ; une récompense n'est comptée qu'une fois et aucun étage collectif n'est créé. Chaque réussite compte dans le même plafond de deux par jour de Paris.
- Les défis absurdes restent soumis aux règles de légalité et à la modération. Toute distinction de saison soumise à un vote communautaire doit rester distincte du vote qui valide une preuve.
- Vérification du calendrier : le [calendrier officiel 2026–2027 du ministère](https://www.education.gouv.fr/calendrier-scolaire-toutes-les-dates-des-cours-et-des-vacances-100148?annee=308) est publié par académie/zone ; Paris relève de la zone C et les vacances diffèrent entre zones. Les périodes Tower suivent le calendrier décidé le 17/11/2026 (S1 décembre–mars, S2 avril–juin, Été juillet–août, S3 septembre–novembre, sans intersaison), pas les trimestres officiels d’un lycée. Aucun calendrier d'établissement ou choix de zone par membre n'est enregistré. Le scrutin de fin de saison est décrit ci-dessous. Cette préparation ne constitue pas un lancement complet.


### Vote communautaire de fin de saison

Après la clôture d’un trimestre, le premier accès à **/tower vote** ou au bouton du panneau ouvre un scrutin unique de 48 h à partir des dix meilleurs du classement clos (au moins deux finalistes requis). Chaque membre actif dispose d’un bulletin, ne peut voter pour lui-même, et ne voit les résultats qu’à la clôture. Une égalité en tête ou l’absence de bulletin ne donne aucun gagnant. Seul un candidat ayant strictement plus de votes que les autres reçoit une distinction affichée : aucun grade, rôle Discord ou étage supplémentaire n’est attribué.

Le scrutin est isolé par communauté et trimestre, créé de façon idempotente et conservé avec les bulletins. Il n’envoie pas de notification publique ; les membres y accèdent dans le salon The Tower via le bouton du panneau ou /tower vote. Les notifications restent réservées aux annonces de preuves/réussites, derrière le drapeau existant.

Les commandes /tower defi, /tower progression, /tower classement et /tower vote sont préparées dans scripts/discord-commands.json et le handler. Elles ne sont pas enregistrées sur Discord par cette PR.

## Code de preuve, contestation et preuves sans quorum

À chaque attribution, le serveur crée pour la tentative un code `TWR-` aléatoire, enregistré par communauté et affiché sur la fiche `/tower` et dans les vues Discord privées. Le dépôt de preuve doit reprendre ce code dans sa description et pointer vers le message contenant la capture ou la composition. Si le jeu ne permet pas d’afficher le code, le membre peut l’ajouter à la composition GameNight qui accompagne la capture. Le code rapproche les éléments présentés ; il ne prouve pas la date à laquelle une capture a été produite.

L’auteur d’une preuve refusée peut ouvrir une seule contestation motivée dans les 24 heures suivant l’annonce du résultat du vote. Le départ est le premier `sentAt` d’une livraison Discord `SENT` du refus, avec identifiant de message, dans le salon de preuves de cette communauté. Une intention en attente ne lance pas le délai ; une nouvelle livraison ne le prolonge pas. Sans annonce effective, le formulaire indique que le délai n’a pas commencé. Si les annonces sont temporairement désactivées ou non configurées, l’intention est conservée et le traitement périodique la reprend après réactivation, sans doubler les livraisons déjà créées. Les tentatives d’un autre membre ne sont pas recevables. L’équipe la traite depuis `/admin/tower-appeals` ; seuls les membres actifs `ADMIN` ou `OWNER` qui n’ont ni participé ni voté peuvent trancher une contestation ordinaire. La décision exige un motif et reste enregistrée. Elle ne rouvre pas le vote. Un refus confirmé ne verse rien. Un refus renversé vérifie l’absence de récompense antérieure et le plafond quotidien dans la transaction ; les crédits d’équipe qui dépassent le plafond restent en attente selon le parcours existant.

Si l’auteur a le rôle GameNight `ADMIN` ou `OWNER`, le propriétaire désigne un arbitre actif au rôle GameNight `MEMBER`, qui n’a ni participé ni voté. Seul cet arbitre peut décider. Le choix d’un membre dépourvu de permissions d’administration Discord reste une vérification de configuration à faire par le propriétaire ; aucune permission Discord n’est modifiée par le code.

Les preuves soumises sans trois votes recevables restent `SUBMITTED`. À J+7, elles sont marquées comme signalées et apparaissent dans la file staff. À J+30, elles reçoivent un horodatage d’archivage si elles sont toujours sans quorum et sans contestation ouverte. Le statut et la preuve sont conservés ; l’archivage ne supprime rien et ne crédite aucun étage. Les traitements concurrents verrouillent les tentatives disponibles, restent limités à leur communauté et ne réémettent pas le signalement ou l’archivage déjà marqué.

Pré-requis de schéma à appliquer et valider avant l’activation : champs `proofCode`, `rejectedAt`, `staffReportedAt`, `archivedAt` sur `TowerChallengeAttempt`, uniques `(communityId, proofCode)` ; table `TowerChallengeAppeal` avec clé unique `(communityId, attemptId)`, l’auteur, motif, dates d’ouverture et d’échéance, statut, arbitre nommé, auteur de la décision, motif de décision et date de décision. Le code et la file restent inactifs tant que la migration et l’activation de lancement ne sont pas autorisées.

## Arbitre fixe — décision du propriétaire du 6 novembre 2026

La configuration est préalable et commune à tous les dossiers de la communauté. Dans la page de modération, seul un OWNER actif choisit un autre membre actif au rôle MEMBER. Le propriétaire vérifie séparément l’absence de droits de gestion Discord. Les changements sont conservés dans TowerArbiterConfigurationChange (acteur, ancien/nouvel arbitre, date) ; le dernier changement définit la configuration courante. Le même verrou transactionnel protège l’ouverture d’un dossier et le changement de configuration. Tout dossier OPEN, même ordinaire ou invisible au propriétaire, interdit un changement.

À l’ouverture d’une contestation staff, l’arbitre configuré est figé dans le dossier. Une rétrogradation ultérieure de l’auteur ne rend pas le dossier accessible aux modérateurs ordinaires. Si l’arbitre devient indisponible, staff ou impliqué, le dossier reste ouvert sans décision ni remplacement. Les anciennes entrées de nomination par dossier sont fermées côté serveur ; une nomination héritée sans configuration préalable ne permet pas de trancher. Sans configuration, le parcours staff est refusé : configurer l’arbitre avant de lancer la recette des contestations. Les motifs de contestation et de décision sont limités à 1000 caractères, comme les colonnes SQL.

La migration additive 20261106150000_tower_fixed_arbiter est requise après celles de #370 et #406. Elle est uniquement testée sur PostgreSQL local à ce stade ; aucune autorisation de migration distante n’est déduite des anciens accords. Aucune configuration réelle d’arbitre, activation de flag ou modification Discord n’est incluse.

## Défis d'équipe : participants confirmés par le capitaine (audit du 23/11/2026, constat 1.5)

Décision de Maxime : le capitaine confirme les participants nommés, et une personne gagne au plus 3 récompenses d'équipe par jour.

- Un membre actif de l'équipe rejoint le défi par « Je participe » ; sa participation reste **en attente** (`TowerChallengeAttemptParticipant.confirmedAt` nul). Sont confirmés d'office : le capitaine (`captainId`, à défaut le créateur de l'équipe) et l'auteur du défi du jour.
- Le capitaine voit, dans l'état d'équipe du bot, un bouton « Confirmer <pseudo> » par participant en attente (4 au plus). Ce sont des composants de message du bot (`gn:tower:confirm:<défi>:<membre>`) : aucune commande n'est ajoutée ni enregistrée chez Discord. Un autre membre reçoit « Seul le capitaine de l'équipe peut confirmer les participants. » La confirmation n'est possible que tant que le défi est en cours (à réaliser ou en vote) ; après le résultat, la liste des récompensés est figée.
- Un participant non confirmé ne dépose pas la preuve et n'est jamais récompensé ; le dépôt exige au moins deux participants confirmés.
- Plafond : au plus 3 récompenses d'équipe par personne et par jour de Paris (`TOWER_TEAM_DAILY_REWARD_CAP`). Le quota partagé solo + équipe (2 par jour) reste en vigueur et est plus strict : le plafond de 3 est un second verrou indépendant. Un gain refusé par un plafond n'est pas une erreur : l'équipe est validée, seul ce participant n'est pas crédité.
- Migration additive `20261124100000_tower_participant_confirmation` (retour arrière manuel : `prisma/rollbacks/20261124100000_tower_participant_confirmation.sql`). Les participants déjà présents avant la migration sont rattrapés (`confirmedAt = joinedAt`) : ils restent récompensables. Appliquée automatiquement après fusion dans `main`.
