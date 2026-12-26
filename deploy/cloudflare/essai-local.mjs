#!/usr/bin/env node
// Fait tourner le Worker de bascule sur cette machine, sans compte Cloudflare (essais seulement, 127.0.0.1) :
//   BASCULE_ENABLED=true PRINCIPAL_URL=http://127.0.0.1:3000 SECOURS_URL=http://127.0.0.1:3001 node deploy/cloudflare/essai-local.mjs 8787
// Coupe le premier serveur pour simuler la panne, relance-le pour le retour.
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import bascule from "./bascule.js";

export function demarrer(env, port = 0) {
  const serveur = createServer(async (req, res) => {
    try {
      const morceaux = [];
      for await (const morceau of req) morceaux.push(morceau);
      const entetes = new Headers();
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        if (!/^(connection|keep-alive|transfer-encoding|content-length|upgrade|expect)$/i.test(req.rawHeaders[i])) {
          entetes.append(req.rawHeaders[i], req.rawHeaders[i + 1]);
        }
      }
      // Sur Cloudflare le domaine ne change pas ; ici on le dit à Next pour que les actions du site passent.
      entetes.set("x-forwarded-host", req.headers.host);
      const reponse = await bascule.fetch(
        new Request(`http://${req.headers.host}${req.url}`, {
          method: req.method,
          headers: entetes,
          body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(morceaux),
          redirect: "manual",
        }),
        env,
      );
      const sortie = {};
      // Node a déjà décompressé le corps : on ne recopie ni l'encodage ni la longueur.
      reponse.headers.forEach((valeur, nom) => {
        if (!/^(content-encoding|content-length|transfer-encoding|connection|set-cookie)$/.test(nom)) sortie[nom] = valeur;
      });
      if (reponse.headers.getSetCookie().length) sortie["set-cookie"] = reponse.headers.getSetCookie();
      res.writeHead(reponse.status, sortie);
      if (reponse.body) Readable.fromWeb(reponse.body).on("error", () => res.destroy()).pipe(res);
      else res.end();
    } catch (erreur) {
      console.error(erreur);
      res.writeHead(502).end();
    }
  });
  return new Promise((ok) => serveur.listen(port, "127.0.0.1", () => ok(serveur)));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const serveur = await demarrer(process.env, Number(process.argv[2] ?? 8787));
  console.log(`Bascule à l'essai sur http://127.0.0.1:${serveur.address().port}`);
}
