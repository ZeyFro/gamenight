# Cahier des charges REATSU + TCG GameNight

2026-12-18 · Maxime

> Cahier de produit de Maxime. Le suivi de chaque ligne se fait désormais dans ce fichier (colonne « État »), synchronisé à la main depuis le document de Maxime, et plus dans [ETAT.md](ETAT.md).

## Principes

- GameNight doit servir à tous les joueurs : solo, duo et groupes. Les soirées deviennent un bonus, pas une obligation.
- C'est Maxime qui décide du produit. Les retours des joueurs sont des idées, pas des ordres.
- Tout est désactivable (animations, sons, notifications) et reste léger sur téléphone.
- 100 % original : aucun visuel officiel, aucun personnage protégé. Exception décidée par Maxime : les cartes TCG, générées par ChatGPT, peuvent reprendre des éléments reconnaissables des jeux tant qu'elles restent gratuites (voir T03). Les noms de jeux n'apparaissent qu'en référence factuelle.
- Pas d'avantage payant. L'argent réel vient en dernier, et seulement pour des cosmétiques dont le contenu est connu avant l'achat. Rien de payant dans le jeu de cartes ni dans le pass.
- Design validé avant le code : une maquette cliquable par écran, plus des variantes Superdesign à comparer. Maxime valide, puis on code. Tout ce qui est visuel ou personnalisable (grades, cosmétiques, boutique, pass, cartes, thèmes) est montré à Maxime pièce par pièce : il dit oui ou non à chacune. Seules les pièces validées entrent dans GameNight.

## Ordre de construction

1. Bloc R : REATSU, tout ce qui peut être automatique.
2. Bloc T : le jeu de cartes (TCG), le plus gros chantier.
3. Blocs V et S : vitrine, cosmétiques, saisons et social.
4. Bloc J : onglet Jeux et premiers achats en argent réel, à la toute fin.

Légende : ⬜ à faire · 🎨 maquette à valider · 🟡 livré, preuve réelle attendue · ✅ validé

## Économie, grades et rangs

Deux échelles séparées : les étages donnent le rang de la Tour, l'XP donne le grade GameNight.

| Ligne | Règle | Détail | État |
| --- | --- | --- | --- |
| E01 | Deux compteurs d'XP | L'XP totale ne baisse jamais et fait le grade. Le solde se dépense en boutique. Dépenser ne ralentit jamais la progression | ⬜ |
| E02 | Rangs de la Tour (étages) | Régulier au départ, Ranker 15 étages, High Ranker 50 + 5 défis réussis dans la saison, Irrégulier 100, Examinateur 175, Gardien 275, Grande Famille 400. King of the Tower réservé à Maxime | ⬜ |
| E03 | Grades GameNight (XP) | Bronze GameNight au départ, Argent niveau 4, Or 10, Platine 20, Diamant 35, Légende 60 | ⬜ |
| E04 | Affichage Discord | Le rang de la Tour place le membre dans la liste des membres. Le grade GameNight colore son pseudo. Rôles validés par Maxime avant création | 🎨 |
| E05 | XP dégressive en jouant | Par jour, tous jeux confondus : 3 premières heures à 100 %, de la 4e à la 6e à 50 %, au-delà de 6 h plus rien | ⬜ |

## Bloc R : REATSU (automatique)

| Ligne | Fonction | Détail | État |
| --- | --- | --- | --- |
| R01 | XP en jouant seul | XP selon le temps de jeu Steam, sans rien faire | ⬜ |
| R02 | Partie détectée (Steam) | 2 potes ou plus lancent le même jeu en même temps : partie enregistrée et XP comptée | ⬜ |
| R03 | Partie détectée (vocal Discord) | Même salon vocal : partie enregistrée. Demande le bot permanent, après le serveur maison | ⬜ |
| R04 | Soirée validée = bonus | Une soirée validée rapporte un gros bonus d'XP en plus de l'XP de jeu | ⬜ |
| R05 | Anti-abus | XP dégressive (voir E05), pas d'XP pour un jeu laissé ouvert sans jouer | ⬜ |
| R06 | Confidentialité | Seuls ceux qui partagent leur activité sont comptés. Réglage clair dans le profil | ⬜ |
| R07 | Notifications | Réglage proposé à l'arrivée sur le serveur, puis commande /notifs à tout moment | ⬜ |
| R08 | Missions | 3 missions du jour + coffre, et missions de la semaine. Aucune punition si on en rate | ⬜ |
| R09 | Affinité entre potes | % en commun, jeux communs, carte d'amitié qui évolue, cosmétiques en duo | ⬜ |
| R10 | Chatbot GameNight | Aide sur l'app, propose à quoi jouer, crée une soirée en parlant. Sur le site et sur Discord | ⬜ |
| R11 | Équipe devient Famille | Renommer « équipe » en « famille » partout (site, /equipe, Discord), en clin d'œil à Tower of God | ⬜ |

## Bloc T : jeu de cartes (TCG GameNight)

| Ligne | Fonction | Détail | État |
| --- | --- | --- | --- |
| T01 | 26 jeux, 30 cartes par jeu (~780 cartes) | Jeux très connus, sans Nintendo : Minecraft, GTA 5, CS2, Valorant, League of Legends, Fortnite, Apex, Call of Duty, Forza, Overwatch, Rainbow Six, Elden Ring, Valheim, Rust, Sea of Thieves, Lethal Company, Phasmophobia, Among Us, Fall Guys, Dead by Daylight, Les Sims, Stardew Valley, Satisfactory, Deadlock, Portal, Garry's Mod. Par jeu : 14 communes, 8 rares, 4 épiques, 3 légendaires, 1 mythique. Validation par Maxime jeu par jeu, une planche de 30 cartes à la fois. D'autres jeux plus tard | ⬜ |
| T02 | 6 raretés | Moteur codé (enum `CardRarity`, migration `20261222120000_card_rarity_mythic_summit`, aucune carte créée). Ordre croissant : Commune, Rare, Épique, Légendaire, Mythique, Sommet. Commune, Rare, Épique, Légendaire, Mythique, chacune avec son effet visuel. Au-dessus : les cartes Sommet (holographiques perso de la team The Tower), très peu nombreuses et quasi introuvables dans les boosters, qui racontent une anecdote sur des potes et admins du serveur (accord des personnes obtenu). Choisies et faites par Maxime lui-même, à la toute fin | ⬜ |
| T03 | Design | Cartes parodiques validées le 18/12 : grande illustration générée par ChatGPT, personnages originaux qui parodient une situation de joueurs (ex. Le Rusheur B, Le Mineur Maudit), nom de la carte en gros, nom du jeu en petit sans « Réf. », cadre coloré selon la rareté. Direction artistique de référence (planche Minecraft du 19/12) : illustration pleine carte, couleurs immersives, bordure selon la rareté, symbole The Tower, numéro de collection, nom humoristique, petite citation, nom du jeu discret. Décision de Maxime (19/12) : les cartes peuvent reprendre des éléments reconnaissables des jeux tant qu'elles restent gratuites. Maxime produit les cartes de son côté (ChatGPT, collègues) et les livre une fois terminées | 🎨 |
| T04 | Obtenir des cartes | 1 booster gratuit par jour joué, +1 par soirée validée, boosters achetables avec le solde d'XP, échanges, cartes exclusives liées aux exploits et aux étages de la Tour. Tout est gratuit : rien de payant dans le TCG. **Tirage par carte** (décision du propriétaire) : Sommet 0,1 %, Mythique 0,2 %, Légendaire 2 %, Épique 6 %, Rare 22 %, Commune 69,7 % (`BOOSTER_RARITY_WEIGHTS`, en pour mille, somme 1 000). **Repli** : si la rareté tirée n'a aucune carte active non exclusive, on prend la rareté juste en dessous, puis plus bas ; s'il n'y a plus rien en dessous, la plus proche au-dessus ; aucune carte du tout = refus sans débit (plus de renormalisation des poids). Chaque carte d'une même rareté est équiprobable. Les cartes exclusives ne sortent jamais d'un booster | ⬜ |
| T05 | Doublons | Recyclage en fragments : commune 1, rare 5, épique 20, légendaire 100. Fabriquer coûte 10 fois plus : 10, 50, 200, 1 000 fragments. **Fabrication au hasard** (décision du propriétaire, 22/12/2026, remplace la fabrication d'une carte précise) : le joueur choisit un jeu et une rareté et reçoit une carte au hasard parmi celles qui lui manquent ; jamais de carte exclusive, inactive, Mythique ou Sommet ; s'il ne lui manque rien dans cette rareté, refus sans débit. Les cartes exclusives comptent dans le 100 % d'un jeu, et l'album dit combien il en manque, sans dire lesquelles. Mythique et Sommet : jamais fabricables, et **sans barème de fragments** : recyclage et boost d'XP refusés (« Cette rareté ne peut pas encore être recyclée. ») tant que leur barème n'est pas fixé (ensembles `RARITIES_WITHOUT_RECYCLING` et `RARITIES_WITHOUT_XP_BOOST`, `RARITIES_NEVER_CRAFTABLE`) ; aucun solde de fragments pour ces raretés. Échanges entre amis seulement, carte contre carte de même rareté (règle inchangée pour Mythique et Sommet, choix par défaut à confirmer), 3 échanges par jour maximum par joueur (jour civil Europe/Paris, comme le booster quotidien, pas une fenêtre glissante ni le jour UTC). Offre annulée automatiquement si l'amitié prend fin. Un joueur bloqué ne peut plus échanger avec vous. Signalement privé possible sur chaque échange. Chiffres à ajuster après tests | ⬜ |
| T06 | Usages | Album, avatar ou vitrine du profil, boosts d'XP temporaires | ⬜ |
| T07 | Ouverture de booster | Animation d'ouverture soignée, désactivable | 🎨 |
| T08 | Discord | Commande /cartes et annonce des cartes Mythique et Sommet | ⬜ |
| T09 | Contenu | Catalogue des ~780 cartes et direction artistique préparés par ChatGPT, validés par Maxime | ⬜ |

## Bloc V : vitrine et cosmétiques

| Ligne | Fonction | Détail | État |
| --- | --- | --- | --- |
| V01 | Les nouveautés | Fenêtre datée après chaque mise à jour, fonctions présentées en cartes, annonce Discord | 🎨 |
| V02 | Boîte à idées | Chacun propose une idée et soutient celles des autres. Les plus soutenues remontent en tête | 🎨 |
| V03 | Boutique tournante | Change chaque lundi, compte à rebours, aperçu de la semaine suivante. Vend des boosters et des cosmétiques, jamais de carte à l'unité, sauf une « carte de la semaine » en vitrine | 🎨 |
| V04 | Cabine d'essayage | Essayer un cosmétique sur son profil avant de l'acheter | 🎨 |
| V05 | Cosmétiques de profil | Cadres holographiques, effets de pseudo, polices, bannières animées, salle des trophées, statut du moment | 🎨 |
| V06 | Thèmes de l'app | Couleur d'accent libre, packs de thème complets, skins de barre d'XP, animations de victoire (sons désactivables) | 🎨 |
| V07 | Récompenses de la Tour | Un cosmétique exclusif tous les 10 étages | ⬜ |
| V08 | Grades XP qui débloquent la boutique | Chaque grade XP (Bronze, Argent, Or, Platine, Diamant, Légende) ouvre un rayon de plus dans la boutique, avec des cosmétiques et des thèmes réservés. Le grade est visible partout : badge sur le profil GameNight, rôle coloré sur Discord. Noms et design des grades à valider en maquette | 🎨 |
| V09 | Progression plus rapide | Revoir les seuils des grades pour monter vite au début. Proposition à valider : Argent au niveau 4, Or 10, Platine 20, Diamant 35, Légende 60 (aujourd'hui : Argent 11, Or 26, Platine 51, Diamant 76, Légende 100) | ⬜ |

## Bloc S : saisons et social

| Ligne | Fonction | Détail | État |
| --- | --- | --- | --- |
| S01 | Pass de saison gratuit | Un seul pass, gratuit, jamais payant. Suit les saisons de la Tour (S1 du 1er décembre 2026 au 31 mars 2027), 30 paliers. Généré automatiquement chaque saison : boosters, fragments et bonus d'XP récurrents, plus un thème de saison (nom, couleurs) décliné sur des modèles de cadres, titres et bannières validés une fois par Maxime. Maxime peut ajouter 2 ou 3 pièces exclusives à la main | ⬜ |
| S02 | Guerre des factions | Les factions sont les familles existantes | ⬜ |
| S03 | Wrapped annuel | Bilan de l'année de chaque joueur et du serveur | ⬜ |

## Bloc J : jeux et argent réel (à la fin)

| Ligne | Fonction | Détail | État |
| --- | --- | --- | --- |
| J01 | Onglet Jeux | À côté de The Tower : mini-jeux dans le navigateur entre potes (duel de cartes, quiz, etc.) | ⬜ |
| J02 | Achats en argent réel | Cosmétiques de profil uniquement, contenu connu avant achat. Jamais dans le TCG ni dans le pass | ⬜ |

## Bloc H : serveur maison et infrastructure

| Ligne | Fonction | Détail | État |
| --- | --- | --- | --- |
| H01 | Revue serveur maison | Avant chaque mise en prod d'un gros morceau REATSU/TCG, vérifier qu'il tient sur le serveur maison (pas seulement Vercel) : charge, mémoire, temps de réponse | ⬜ |
| H02 | Crons optimisés | Revoir la fréquence et le coût de tous les cron (steam-library-sync, notification-executor, etc.) pour un serveur qui tourne 24 h/24, 7 j/7 chez Maxime, pas une fonction serverless facturée à l'appel | ⬜ |
| H03 | Config serveur maison | Docker, Cloudflare Tunnel, sauvegardes, supervision, bascule automatique vers Vercel en lecture seule si coupure (détail existant : docs/HEBERGEMENT_SERVEUR_MAISON.md) | ⬜ |
| H04 | Audit rétroactif | Repasser sur tout ce qui a été codé depuis le début du projet pour confirmer que rien ne suppose Vercel/Neon de façon irréversible | ⬜ |
| H05 | Alerte Telegram en cas de panne | Notification automatique sur Telegram si le serveur maison s'éteint ou perd internet (alerte indépendante du serveur et de Discord) | ⬜ |

## Ce qu'on ne fait pas

- Booster toutes les 15 minutes pour faire revenir sans jouer.
- Séries de jours qui se cassent et punissent une absence.
- Tout ce qui donne un avantage payant.
- Visuels officiels, personnages protégés, images générées, hors cartes TCG (voir T03).

## Questions encore ouvertes

- R11 : renommer aussi les rôles et salons Discord « équipe », ou seulement le site et la commande ?
- E05 : quantité d'XP par heure de jeu.
- V03 : prix des cosmétiques en XP.
- Calendrier cible de chaque bloc.
- T03 : volet juridique des cartes reprenant des éléments de jeux, à revoir plus tard avec Maxime.
