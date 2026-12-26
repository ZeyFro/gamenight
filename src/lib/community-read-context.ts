import { AsyncLocalStorage } from "node:async_hooks";
import { cache } from "react";

// Explicitement limité à un chargement de page. Aucun cache global de droits,
// aucune réutilisation dans les mutations ou les livraisons Discord.
const reads = new AsyncLocalStorage<Map<string, Promise<unknown>>>();

export function withCommunityReadContext<T>(read: () => Promise<T>): Promise<T> {
  return reads.run(new Map(), read);
}

// Hors d'un contexte explicite : React garde la même table pendant le rendu d'UNE requête (une page relisait sinon les
// adhésions jusqu'à 17 fois). Hors rendu (action, route, cron), `cache` ne retient rien : chaque appel relit la base.
const perRender = cache(() => new Map<string, Promise<unknown>>());

export function communityRead<T>(key: string, read: () => Promise<T>): Promise<T> {
  const context = reads.getStore() ?? perRender();
  const existing = context.get(key);
  if (existing) return existing as Promise<T>;
  const promise = read();
  context.set(key, promise);
  return promise;
}
