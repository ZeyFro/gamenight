import { crc32, deflateSync } from "node:zlib";

const EPOQUE_DISCORD = 1420070400000n;
let suite = 0n;
/** Identifiant Discord daté de l'heure (simulée) courante, toujours croissant dans une même milliseconde. */
export const flocon = () => String(((BigInt(Date.now()) - EPOQUE_DISCORD) << 22n) | (suite++ & 0xfffn));

export const json = (statut, corps, entetes = {}) => ({ statut, corps, entetes });
export const vide = (statut = 204) => ({ statut });

/** Nombre stable tiré d'un texte : mêmes réponses d'un lancement à l'autre. */
export const nombre = (texte, max) => crc32(Buffer.from(String(texte))) % max;

/** Vraie image PNG unie (l'optimiseur d'images de Next la décode réellement). */
export function png(graine, largeur = 264, hauteur = 352) {
  const couleur = [nombre(`${graine}r`, 200) + 28, nombre(`${graine}v`, 200) + 28, nombre(`${graine}b`, 200) + 28];
  const ligne = Buffer.concat([Buffer.from([0]), Buffer.alloc(largeur * 3, Buffer.from(couleur))]);
  const bloc = (type, donnees) => {
    const contenu = Buffer.concat([Buffer.from(type), donnees]);
    const taille = Buffer.alloc(4), somme = Buffer.alloc(4);
    taille.writeUInt32BE(donnees.length);
    somme.writeUInt32BE(crc32(contenu));
    return Buffer.concat([taille, contenu, somme]);
  };
  const entete = Buffer.alloc(13);
  entete.writeUInt32BE(largeur, 0);
  entete.writeUInt32BE(hauteur, 4);
  entete.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    bloc("IHDR", entete),
    bloc("IDAT", deflateSync(Buffer.concat(Array(hauteur).fill(ligne)))),
    bloc("IEND", Buffer.alloc(0)),
  ]);
}
export const image = (graine) => ({ statut: 200, corps: png(graine), entetes: { "content-type": "image/png", "cache-control": "public, max-age=3600" } });
export const html = (corps, statut = 200) => ({ statut, corps: `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Faux service</title><body style="font:16px sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem">${corps}</body></html>`, entetes: { "content-type": "text/html; charset=utf-8" } });
export const echapper = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
