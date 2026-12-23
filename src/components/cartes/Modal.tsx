"use client";

import { useEffect, useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import styles from "./Modal.module.css";

/**
 * Fenêtre des écrans cartes : `<dialog>` natif, donc fond inerte, Échap et focus gardé dedans. Montée = ouverte.
 * `locked` : une demande est en cours, on ne ferme pas. `fallback` : où rendre le focus si le bouton d'origine a disparu.
 */
export function Modal({ title, onClose, locked = false, fallback, wide = false, children }: {
  title: string;
  onClose: () => void;
  locked?: boolean;
  fallback?: RefObject<HTMLElement | null>;
  wide?: boolean;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const opener = useRef<Element | null>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    opener.current = document.activeElement;
    if (!element.open) element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => () => {
    const origin = opener.current;
    const usable = origin instanceof HTMLElement && origin.isConnected && origin !== document.body && !origin.matches(":disabled");
    (usable ? origin : fallback?.current)?.focus();
  }, [fallback]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className={`${styles.modal} ${wide ? styles.wide : ""}`}
      onCancel={(event) => {
        event.preventDefault();
        if (!locked) onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current && !locked) onClose();
      }}
    >
      <div className={styles.body}>
        <div className={styles.head}>
          <h2 id={titleId}>{title}</h2>
          <button type="button" className={styles.close} aria-label="Fermer" disabled={locked} onClick={onClose}>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
