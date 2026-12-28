# Protection contre les attaques et les robots (serveur maison)

Quatre étages, du plus loin au plus près :

1. **Cloudflare, automatique** : protection DDoS sur toutes les offres, sans réglage ni limite de volume. L'adresse de la maison n'est
   jamais publiée : le tunnel sort du serveur, aucun port n'est ouvert sur la box.
2. **Cloudflare, à régler le jour de la bascule** :
   - règle WAF : bloquer les chemins qui commencent par `/api/cron` ou `/api/backfill` ;
   - la règle de débit gratuite (une seule, comptée par IP sur 10 secondes, sur le chemin) : `/api/` au-delà de 100 demandes,
     sauf `/api/discord/interactions` ;
   - « Always Use HTTPS » ;
   - **Bot Fight Mode : éteint au départ.** Il ne se règle pas et une règle ne peut pas l'écarter : il pourrait gêner les
     commandes Discord. À n'essayer qu'en vérifiant `/assistant` juste après ;
   - pendant une attaque : « Under Attack Mode » à la main, en sachant que les commandes Discord peuvent s'arrêter le temps qu'il dure.
3. **Garde du serveur** (`scripts/garde-trafic.mjs`, toujours active), par visiteur et par processus : 100 pages ou actions par 10 secondes, 25 en
   même temps, 600 fichiers par 10 secondes (429) ; 250 demandes en cours par processus (503 immédiat), adresses de robots refusées sans dessiner de page (404). Les tâches du
   serveur, la santé et Discord ne sont jamais limités.
4. **Docker** : l'application ne peut pas prendre toute la mémoire ni créer des processus sans fin (`deploy/compose.yaml`) ; si elle
   tombe, elle est relancée, et la base reste debout.

Voir les refus : `docker compose -f deploy/compose.yaml logs app | grep garde`.

Sources Cloudflare : [DDoS](https://developers.cloudflare.com/ddos-protection/),
[règles de débit](https://developers.cloudflare.com/waf/rate-limiting-rules/),
[interactions entre protections](https://developers.cloudflare.com/waf/feature-interoperability/).
