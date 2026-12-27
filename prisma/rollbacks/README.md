# Retours arrière des migrations (manuels)

Un fichier `<nom de la migration>.sql` par migration créée à partir du 23 novembre 2026 (garde : `src/lib/migrations-rollback.test.ts`).

- **Jamais exécuté automatiquement** : ni par le build, ni par `migrate-production.yml`.
- Sert seulement sur décision de Maxime, après un incident, et **après** être revenu au code précédent.
- Lignes d’en-tête lues pour remettre la fonction : `-- rejouer : <nom>` (migration plus tardive que ce script défait aussi : son nom s’ajoute à la requête) et `-- puis : <SQL>;` (requête à exécuter ensuite). La CI vérifie que le schéma complet revient.
- Ne jamais utiliser `prisma migrate resolve --rolled-back` après un retour arrière : Prisma le refuse (P3012), il ne sert qu’à une migration **échouée**.
- Testé dans la CI (`src/lib/migrations-rollback.integration.test.ts`) : dans une transaction annulée, le retour arrière puis la migration s'enchaînent sans erreur sur la base de test.
- Une migration additive se défait en supprimant ce qu'elle ajoute : **les données écrites dans ces colonnes depuis la migration sont perdues**. Préférer laisser la colonne en place (l'ancien code l'ignore) : le retour arrière n'est utile que si la migration elle-même gêne.

Procédure complète : [docs/MIGRATIONS.md](../../docs/MIGRATIONS.md), section « Retour arrière d'une migration ».
