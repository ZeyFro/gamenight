# Mini-jeux (J01) : quiz et duel de cartes

Interrupteur `MINI_GAMES_ENABLED` (`true` exactement), éteint par défaut. Éteint : `/mini-jeux` répond 404, le lien sur `/tower` disparaît, les actions refusent, aucune table n'est lue.

## Quiz du jour (`/mini-jeux/quiz`)
- 5 questions, identiques pour tout le serveur, renouvelées à minuit (heure de Paris). Banque : `src/lib/mini-games/questions.ts` (côté serveur seulement).
- Pas de répétition avant plusieurs jours : la banque défile de 5 questions par jour (ordre propre au serveur) puis reboucle. Avec 90 questions, une question ne revient pas avant 18 jours, pour chaque joueur, sans rien lire en base. Limites : une mise en ligne qui change la banque rebat l'ordre (une question récente peut alors revenir une fois) ; deux serveurs ont chacun leur ordre.
- Une seule réponse par question (clé primaire `GameQuizAnswer`). La bonne réponse n'est envoyée qu'après avoir répondu.
- Scores du jour : joueurs du serveur ayant fini, profils masqués exclus, pseudos filtrés.

## Duel de cartes (`/mini-jeux/duel`)
- 3 cartes différentes tirées au hasard, côté serveur, dans la collection de chacun (cartes actives). Il faut 3 cartes différentes de chaque côté.
- Annuler ou refuser puis relancer ne change pas les mains : la paire garde les mêmes jusqu'à minuit (heure de Paris), ou jusqu'à un duel fini.
- Chacun choisit l'ordre de ses cartes en secret. À chaque manche, la carte la plus rare gagne ; à rareté égale, manche nulle.
- Rien n'est mis en jeu : les collections sont seulement lues. Ni XP ni monnaie.
- La main adverse n'est envoyée au navigateur qu'une fois le duel fini ; une carte que le lecteur ne possède pas n'apparaît que par sa rareté.
- Un seul duel en cours par paire, 10 duels lancés par jour et par personne. Celui qui reçoit peut refuser. Un profil masqué ne peut ni être défié ni défier.
- Avec `POTES_FRIENDS_ENABLED`, on ne défie que ses amis.
- Sans `TCG_ENABLED` ou sans carte active au catalogue : « Les cartes arrivent bientôt ».

## À savoir
- Aucune notification (ni Discord ni cloche) : le pote voit le défi en ouvrant la page.
- Pas de blocage général entre joueurs. Le seul blocage existant (échanges de cartes, #1042) est limité aux échanges : il ne s’applique ni au duel ni au quiz. Si un blocage général arrive, le filtre unique est `visiblePlayers` (`src/lib/mini-games/players.ts`).
- Migration `20261224120000_mini_games` (additive), retour arrière dans `prisma/rollbacks/`.
