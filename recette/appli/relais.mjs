// Relais TCP : `node relais.mjs "ecoute:port>hote:port" …`. Seul conteneur relié à la machine hôte ; il ne transporte
// que des connexions ENTRANTES vers des services fixes, il ne donne donc aucune sortie à l'application.
import net from "node:net";

for (const regle of process.argv.slice(2)) {
  const [ecoute, cible] = regle.split(">");
  const [hoteEcoute, portEcoute] = ecoute.split(":");
  const [hote, port] = cible.split(":");
  net
    .createServer({ allowHalfOpen: true }, (entree) => {
      const sortie = net.connect({ host: hote, port: Number(port), allowHalfOpen: true });
      const fermer = () => { entree.destroy(); sortie.destroy(); };
      entree.on("error", fermer);
      sortie.on("error", fermer);
      entree.pipe(sortie);
      sortie.pipe(entree);
    })
    .on("error", (erreur) => { console.error(`relais ${regle} : ${erreur.message}`); process.exit(1); })
    .listen(Number(portEcoute), hoteEcoute);
}
