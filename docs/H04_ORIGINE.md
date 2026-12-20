# H04.3 — Origine publique et isolement

Proposition : une origine HTTPS explicite pour les liens Discord et une politique de sécurité indépendante de la plate-forme. En l’absence de configuration maison, préserver la résolution Vercel et les blocages Preview. Une valeur locale ne doit jamais lever un blocage Preview. Ne pas déduire une origine publique des en-têtes d’une requête.

Le risque est de publier des liens pointant vers le mauvais hôte ou de laisser une copie de recette envoyer des messages. Avant ouverture, tester les invitations, MP, boutons, OAuth et Activity avec un serveur isolé. Conserver une seule instance émettrice. Ne pas toucher aux médias ni au cycle d’arrêt.
