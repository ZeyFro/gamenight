"use client";

import { useEffect } from "react";

/**
 * Traduction par le navigateur (décision C095 du 30/11/2026) : aucune traduction n'est intégrée au site, c'est le bouton
 * de traduction du navigateur (Google Traduction) qui traduit la page. Google Traduction déplace les nœuds de texte dans
 * ses propres éléments : React croit alors posséder ces nœuds et jette « Failed to execute 'removeChild' on 'Node' :
 * The node to be removed is not a child of this node », ce qui fige la page au premier changement d'état (audit visuel,
 * C095). Le correctif connu est de rendre inoffensives les mutations qui visent un nœud déplacé : on ne retire ni
 * n'insère rien et on laisse l'extension tranquille. Le garde est idempotent et ne touche à rien quand le nœud est
 * bien à sa place (comportement normal de React).
 */
const GUARD_MARK = "__gamenightTranslationGuard";

type GuardedNodePrototype = Node & { [GUARD_MARK]?: true };

export function installTranslationGuard(target?: Node): boolean {
  if (typeof Node === "undefined") return false;
  const proto = (target ?? Node.prototype) as GuardedNodePrototype;
  if (proto[GUARD_MARK]) return false;
  const originalRemoveChild = proto.removeChild;
  const originalInsertBefore = proto.insertBefore;
  const originalReplaceChild = proto.replaceChild;
  if (!originalRemoveChild || !originalInsertBefore || !originalReplaceChild) return false;

  proto.removeChild = function guardedRemoveChild(this: Node, child: Node) {
    // Le nœud a été déplacé par la traduction : ne rien faire plutôt que jeter.
    if (child.parentNode !== this) return child;
    return originalRemoveChild.call(this, child);
  } as typeof Node.prototype.removeChild;
  proto.insertBefore = function guardedInsertBefore(this: Node, node: Node, reference: Node | null) {
    if (reference && reference.parentNode !== this) return node;
    return originalInsertBefore.call(this, node, reference);
  } as typeof Node.prototype.insertBefore;
  proto.replaceChild = function guardedReplaceChild(this: Node, node: Node, child: Node) {
    if (child.parentNode !== this) return child;
    return originalReplaceChild.call(this, node, child);
  } as typeof Node.prototype.replaceChild;
  proto[GUARD_MARK] = true;
  return true;
}

/** Monté une seule fois par le layout racine, avant toute interaction. */
export function TranslationGuard() {
  useEffect(() => {
    installTranslationGuard();
  }, []);
  return null;
}
