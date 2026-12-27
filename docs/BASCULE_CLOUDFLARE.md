# Bascule automatique vers Vercel en lecture seule (H03)

Code : `deploy/cloudflare/bascule.js`, un Worker Cloudflare sans dépendance. **Rien n'est installé** : tant qu'il n'est pas posé sur Cloudflare avec `BASCULE_ENABLED=true`, rien ne change. Pas à pas : [GUIDE_JOUR_J.md](GUIDE_JOUR_J.md), dernière partie.

## Ce qu'il fait
Chaque demande essaie d'abord le serveur maison. Le retour est donc automatique.

| Demande, serveur maison injoignable | Réponse |
|---|---|
| Page ou fichier (`GET`, `HEAD`) | Vercel (bandeau « GameNight est en pause ») |
| Vercel sans l'en-tête `x-gn-lecture-seule` | « en pause », **rien ne lui est envoyé** |
| Page ou fichier, mais Vercel sans copie récente (`/api/secours/copie`) | « en pause » (voir plus bas) |
| Commande ou bouton Discord (`/api/discord/interactions`) | Vercel, qui répond « en pause » en privé |
| Toute autre écriture | « en pause », **sans atteindre Vercel** |
| `/api/health`, `/api/cron`, `/api/backfill` | jamais de secours : la surveillance voit la panne |

« Injoignable » : pas de connexion, ou code 502, 504, 520 à 527, 530 (ce que Cloudflare renvoie quand le tunnel ou l'application est arrêté), ou aucune réponse en 8 s (page) ou 2 s (Discord). Une réponse signée par l'application (`x-gn-app`) est gardée telle quelle, même en 502 (service voisin en panne). Une écriture n'est jamais coupée au bout d'un délai. Après deux échecs de suite, ou cinq réponses trop lentes, le serveur maison n'est plus attendu pendant 20 s. Une écriture dont la réponse se perd est annoncée « peut-être pas enregistrée ».

## Réglages du Worker
| Variable | Valeur |
|---|---|
| `BASCULE_ENABLED` | `true` pour allumer (toute autre valeur : tout va au serveur maison) |
| `SECOURS_URL` | adresse Vercel de production (`https://….vercel.app`) |
| `HEALTH_CHECK_SECRET` | type **Secret**, le même que sur Vercel : le Worker le présente à `/api/secours/copie`. Sans lui, aucune page du secours |
| `AGE_MAX_COPIE_HEURES` | facultatif : 48. Au-delà, la copie est trop vieille pour être montrée |
| `DELAI_PAGE_MS`, `DELAI_DISCORD_MS`, `PAUSE_SECONDES` | facultatifs : 8000, 2000, 20 |
| `PRINCIPAL_URL` | **vide sur Cloudflare** (essai local seulement) |

## Ce que le secours montre, et ses limites
- Vercel doit garder `READ_ONLY_MODE=true` en permanence, et être redéployé après ce réglage : la bascule le vérifie (une fois par minute) avant de lui envoyer quoi que ce soit.
- Le secours montre **la dernière copie** de la base du serveur (ci-dessous), pas les données du moment de la panne.
- Rester connecté suppose le même `AUTH_SECRET` sur le serveur et sur Vercel. On ne peut pas se connecter pendant la pause.
- Une commande Discord que le serveur maison traiterait en plus de 2 s serait annoncée « en pause » alors qu'elle a pu être faite.
- Une courte bascule est possible pendant un redémarrage de l'application.
- Offre gratuite des Workers : 100 000 demandes par jour (chaque fichier compte). Régler la route sur **Fail open** : au-delà, Cloudflare envoie tout droit au serveur maison, sans secours, au lieu d'une erreur.

## Comptes supprimés et membres exclus (#1151)
Après le jour J, seule la base du serveur change. Pour qu'un compte supprimé ou un membre exclu disparaisse aussi du secours, le serveur **recopie sa base dans Neon** (`deploy/copie-secours.sh`, minuteur `deploy/secours/`).

- Le minuteur passe chaque minute. Il recopie dès qu'une suppression de compte, une exclusion (ou un départ), une communauté suspendue ou une coupure de session est enregistrée, et sinon toutes les 12 h (`SECOURS_COPIE_HEURES`). Le reste du temps, Neon n'est pas contacté.
- Avant de recopier après un retrait, le secours est mis **en pause** ; il n'en sort qu'une fois la copie entière écrite, en une seule transaction. Une copie qui échoue le laisse en pause, et la sonde le signale.
- **La bascule ne montre aucune page sans copie de moins de 48 h** : allumer `BASCULE_ENABLED` sans avoir installé la copie ne suffit pas. Conséquence : pendant une longue panne, le secours finit par afficher « en pause » (au plus tôt après 36 h, au plus tard après 48 h).
- Rien n'est écrit si Vercel n'annonce pas la lecture seule, avant la première copie faite à la main, ou si la base du serveur a perdu plus de la moitié de ses comptes.
- **Revenir en arrière** : `sudo systemctl disable --now gamenight-copie-secours.timer`, à faire **avant** de rouvrir Vercel en écriture.
- Il reste une fenêtre : si le serveur tombe dans la minute ou deux qui suivent un retrait, avant la fin de la copie, le secours peut encore le montrer jusqu'au retour du serveur.
- Une exclusion du serveur Discord n'est connue de GameNight qu'à la prochaine connexion de la personne (ou par un retrait fait dans la base) : le secours suit ce que sait le serveur, pas davantage.

## Essayé en local, sans Cloudflare
`src/lib/deploy-secours.integration.test.ts` : deux bases PostgreSQL locales, un compte supprimé et un membre exclu après la copie, puis la copie suivante, un échec de copie et les refus.

`src/lib/deploy-bascule.test.ts` : faux serveur maison coupé puis rallumé, faux Vercel, en vrai HTTP. À la main :

```sh
BASCULE_ENABLED=true PRINCIPAL_URL=http://127.0.0.1:3000 SECOURS_URL=http://127.0.0.1:3001 node deploy/cloudflare/essai-local.mjs 8787
```

## Ce qui demande un vrai compte Cloudflare (non vérifié)
1. Un domaine dans Cloudflare et le tunnel du serveur (étapes du guide), avec un enregistrement DNS « proxied » : c'est l'origine que le Worker joint.
2. Créer le Worker, coller le code, poser les variables et la route `TON_DOMAINE/*`.
3. Vérifier que le moteur de Cloudflare accepte le code tel quel (essayé avec Node seulement).
4. Vérifier les codes réellement vus par le Worker quand le serveur est éteint, le tunnel coupé, ou l'application arrêtée.
5. Vérifier qu'une action du site et une commande Discord passent à travers le Worker, puis les couper.
6. Vérifier que Vercel accepte d'être appelé à son adresse `vercel.app` (protection de déploiement éteinte en production) et que la session reste ouverte.
7. La copie vers **Neon** (#1151), jamais essayée contre Neon : droit d'effacer et recréer le schéma `public`, durée, compute et stockage consommés (quota gratuit), et l'historique de Neon (retour à un instant passé), qui garde quelques heures les données effacées.
8. Le minuteur systemd et l'image `outils` (PostgreSQL 18) sur le serveur : la copie a été essayée en PostgreSQL 16, hors conteneur.
