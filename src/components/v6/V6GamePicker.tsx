"use client";

import Link from "next/link";
import { useRef } from "react";
import { albumGameHref } from "@/components/cartes/album-format";
import styles from "./V6GamePicker.module.css";

export interface AlbumChoice { key: string; name: string; owned: number; total: number }

/** Le nom du jeu, tel que dans la maquette. Avec plusieurs jeux, il ouvre la liste, chacun avec sa progression. */
export function V6GamePicker({ current, choices }: { current: { key: string; name: string }; choices: AlbumChoice[] }) {
  const box = useRef<HTMLDetailsElement>(null);
  const label = useRef<HTMLElement>(null);
  const close = () => { if (box.current) box.current.open = false; };
  if (choices.length < 2) return <p>{current.name}</p>;
  return (
    <details
      ref={box} className={styles.picker}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}
      onKeyDown={(event) => { if (event.key === "Escape" && box.current?.open) { close(); label.current?.focus(); } }}
    >
      <summary ref={label}><span className="sr-only">Changer de jeu : </span>{current.name}<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2.5 4.5 3.5 3.5 3.5-3.5" /></svg></summary>
      <ul tabIndex={-1}>
        {choices.map(({ key, name, owned, total }) => (
          <li key={key}><Link href={albumGameHref(key)} aria-current={key === current.key ? "page" : undefined} onClick={close}><span>{name}</span><small>{owned}/{total}</small></Link></li>
        ))}
      </ul>
    </details>
  );
}
