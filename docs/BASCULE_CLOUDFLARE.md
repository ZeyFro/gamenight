# Bascule automatique vers Vercel en lecture seule (H03)

Code : `deploy/cloudflare/bascule.js`, un Worker Cloudflare sans dépendance. **Rien n'est installé** : tant qu'il n'est pas posé sur Cloudflare avec `BASCULE_ENABLED=true`, rien ne change. Pas à pas : [GUIDE_JOUR_J.md](GUIDE_JOUR_J.md), dernière partie.

## Ce qu'il fait
Chaque demande essaie d'abord le serveur maison. Le retour est donc automatique.

| Demande, serveur maison injoignable | Réponse |
|---|---|
| Page ou fichier (`GET`, `HEAD`) | Vercel (bandeau « GameNight est en pause ») |
| Vercel sans l'en-tête `x-gn-lecture-seule` | « en pause », **rien ne lui est envoyé** |
| Commande ou bouton Discord (`/api/discord/interactions`) | Vercel, qui répond « en pause » en privé |
| Toute autre écriture | « en pause », **sans atteindre Vercel** |
| `/api/health`, `/api/cron`, `/api/backfill` | jamais de secours : la surveillance voit la panne |

« Injoignable » : pas de connexion, ou code 502, 504, 520 à 527, 530 (ce que Cloudflare renvoie quand le tunnel ou l'application est arrêté), ou aucune réponse en 8 s (page) ou 2 s (Discord). Une réponse signée par l'application (`x-gn-app`) est gardée telle quelle, même en 502 (service voisin en panne). Une écriture n'est jamais coupée au bout d'un délai. Après deux échecs de suite, ou cinq réponses trop lentes, le serveur maison n'est plus attendu pendant 20 s. Une écriture dont la réponse se perd est annoncée « peut-être pas enregistrée ».

## Réglages du Worker
| Variable | Valeur |
|---|---|
| `BASCULE_ENABLED` | `true` pour allumer (toute autre valeur : tout va au serveur maison) |
| `SECOURS_URL` | adresse Vercel de production (`https://….vercel.app`) |
| `DELAI_PAGE_MS`, `DELAI_DISCORD_MS`, `PAUSE_SECONDES` | facultatifs : 8000, 2000, 20 |
| `PRINCIPAL_URL` | **vide sur Cloudflare** (essai local seulement) |

## Ce que le secours montre, et ses limites
- Vercel doit garder `READ_ONLY_MODE=true` en permanence, et être redéployé après ce réglage : la bascule le vérifie (une fois par minute) avant de lui envoyer quoi que ce soit.
- **Suppression de compte, à trancher avant de mettre en service** (#1151) : Neon n'est plus mis à jour, donc un compte supprimé (ou un membre exclu) après le jour J reste lisible sur le secours pendant une panne. Choix : rejouer les suppressions dans Neon, limiter la durée du secours, ou le dire sur la page de confidentialité.
- Neon n'est pas mis à jour après la bascule : le secours montre **les données du jour J**. Un compte créé depuis n'y est pas connecté.
- Rester connecté suppose le même `AUTH_SECRET` sur le serveur et sur Vercel. On ne peut pas se connecter pendant la pause.
- Une commande Discord que le serveur maison traiterait en plus de 2 s serait annoncée « en pause » alors qu'elle a pu être faite.
- Une courte bascule est possible pendant un redémarrage de l'application.
- Offre gratuite des Workers : 100 000 demandes par jour (chaque fichier compte). Régler la route sur **Fail open** : au-delà, Cloudflare envoie tout droit au serveur maison, sans secours, au lieu d'une erreur.

## Essayé en local, sans Cloudflare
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
