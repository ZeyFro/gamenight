import { APPEARANCE_COOKIE, isNewDesignEnabled } from "@/lib/appearance";
import { APP_STYLE_COOKIE } from "@/lib/app-style";
import { isAppThemesEnabled, isBoosterSpectacleEnabled } from "@/lib/spectacle-flags";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LegalEmail, LegalPage, LegalValue } from "@/components/legal/LegalPage";
import { getLegalConfig, isLegalPagesEnabled } from "@/lib/legal-pages";
import { isSteamShareDefaultEnabled } from "@/lib/steam-share-prompt";
import { pageMetadata } from "@/lib/page-title";

export const dynamic = "force-dynamic";
export const metadata = pageMetadata("Politique de confidentialité");

/** Un tableau large défile dans sa propre zone (clavier compris) : la page ne déborde pas sur un téléphone. */
function Defilant({ nom, children }: { nom: string; children: React.ReactNode }) {
  return <div className="overflow-x-auto" role="region" aria-label={nom} tabIndex={0}>{children}</div>;
}

export default function ConfidentialitePage() {
  if (!isLegalPagesEnabled()) notFound();
  const config = getLegalConfig();
  const deletionOpen = process.env.ACCOUNT_DELETION_ENABLED === "true";
  return (
    <LegalPage title="Politique de confidentialité">
      <section className="flex flex-col gap-2">
        <h2>Responsable du traitement</h2>
        <p>Éditeur : <LegalValue value={config.publisher} />. Contact pour toute question ou demande : <LegalEmail email={config.contactEmail} label={config.publisher} />.</p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Données collectées, finalités, durées</h2>
        <Defilant nom="Tableau des données collectées">
          <table>
            <thead><tr><th>Données</th><th>Finalité</th><th>Base légale</th><th>Durée</th></tr></thead>
            <tbody>
              <tr><td>Identifiant, pseudo et avatar Discord ; liste des serveurs Discord dont tu es membre ; adresse e-mail transmise par Discord à la connexion (jamais enregistrée dans la base, seulement conservée dans le cookie de session chiffré)</td><td>Connexion et contrôle d’accès au serveur</td><td>Exécution du service</td><td>Durée du compte</td></tr>
              <tr><td>Jetons de connexion Discord (chiffrés)</td><td>Actualiser ton pseudo et ton avatar</td><td>Intérêt légitime</td><td>Durée du compte</td></tr>
              <tr><td>Profil : couleur, bannière, préférences, niveaux de jeu, matériel, jour et mois d’anniversaire (sans l’année)</td><td>Personnalisation et organisation des soirées</td><td>Exécution du service</td><td>Durée du compte</td></tr>
              <tr><td>Identifiants de plateformes de jeu (Steam, PlayStation, Xbox, Switch, Epic, Battle.net, Riot), saisis volontairement ou importés depuis tes comptes liés Discord avec ton accord</td><td>Retrouver tes potes et mesurer certains défis</td><td>Consentement (saisie volontaire)</td><td>Jusqu’à ton effacement ou la suppression du compte</td></tr>
              {isSteamShareDefaultEnabled() ? (
                <>
                  <tr><td>Si tu lies ton compte Steam : jeux possédés</td><td>Bibliothèque commune</td><td>Consentement (liaison volontaire)</td><td>Jusqu’à la suppression de la liaison ou du compte</td></tr>
                  <tr><td>Partage de ton activité Steam, actif par défaut quand Steam est lié : jeu en cours, dernier jeu lancé, temps de jeu, succès et mise à jour périodique de ta bibliothèque</td><td>Indicateur « En jeu », dernière activité visible des membres, XP, validation des défis mesurables</td><td>Intérêt légitime, avec droit d’opposition à tout moment (« Ne pas partager », ou ton profil, onglet Jeux et rôles). L’information s’affiche avant le début du partage d’un compte déjà lié</td><td>Jusqu’à ton opposition : ensuite plus rien n’est lu en arrière-plan ni montré aux autres. Compteurs journaliers de temps de jeu : environ 30 jours ; l’XP gagnée est conservée avec le compte</td></tr>
                </>
              ) : (
                <tr><td>Si tu lies ton compte Steam : jeux possédés, jeu en cours, et temps de jeu ou succès lus pour mesurer certains défis</td><td>Bibliothèque commune, indicateur « En jeu », validation des défis mesurables</td><td>Consentement (liaison volontaire)</td><td>Jusqu’à la suppression de la liaison ou du compte</td></tr>
              )}
              <tr><td>Si tu l’actives dans ton profil (réglage séparé, éteint par défaut) : nom du jeu que Discord affiche, heure de début et de fin ; et, pour les parties en vocal, qui a joué avec qui. Jamais le son, jamais ton statut personnalisé.</td><td>XP de jeu, parties entre potes, souvenirs de soirées vocales</td><td>Consentement (retrait à tout moment)</td><td>30 jours pour le temps de jeu, 1 an pour les soirées vocales ; effacé dès le retrait</td></tr>
              <tr><td>Activité : soirées, votes, notes, disponibilités, tournois, familles, candidatures, XP, badges, classements, défis The Tower (texte et code de preuve, consentement de publication)</td><td>Fonctionnement du service</td><td>Exécution du service</td><td>Durée du compte. À la suppression du compte, tes défis solo et leurs preuves sont supprimés ; la preuve des défis de famille est effacée</td></tr>
              <tr><td>Chat de soirée, photos et vidéos de galerie, bannières</td><td>Échanges et souvenirs entre invités</td><td>Exécution du service ; accord des personnes visibles</td><td>Chat : 7 jours après la fin de la soirée lorsque la purge automatique est active ; médias : durée du compte ou suppression par un administrateur</td></tr>
              <tr><td>Notifications dans l’application et messages privés Discord ; abonnements de notification du navigateur (facultatifs) ; liens privés d’agenda</td><td>Te prévenir de ce qui te concerne</td><td>Exécution du service ; consentement pour le navigateur</td><td>Durée du compte ou jusqu’à désactivation</td></tr>
              <tr><td>Signalements de modération (extrait du message limité à 500 caractères, identifiants Discord)</td><td>Modération et sécurité</td><td>Intérêt légitime ; obligation légale</td><td>Jusqu’à leur suppression par l’équipe de modération (aucune purge automatique). À la suppression du compte de l’auteur ou de la personne qui signale, ses identifiants et l’extrait de son message sont effacés</td></tr>
              <tr><td>Si le serveur l’active : temps passé dans les salons vocaux d’une soirée</td><td>Statistiques de la soirée, visibles de son créateur et des administrateurs invités</td><td>Consentement</td><td>30 jours, puis suppression automatique</td></tr>
              <tr><td>Si le serveur l’active : date de début de ton boost Nitro du serveur, lue chez Discord</td><td>Badge et rôle de soutien cosmétiques, bonus de 10 % sur l’XP gagnée pendant le boost</td><td>Intérêt légitime</td><td>Durée du compte ; le rôle est retiré à la fin du boost</td></tr>
              <tr><td>Journaux techniques (peuvent contenir ton identifiant Discord en cas d’erreur)</td><td>Sécurité et dépannage</td><td>Intérêt légitime</td><td>Selon l’offre de l’hébergeur : actuellement 1 heure pour les journaux d’exécution</td></tr>
            </tbody>
          </table>
        </Defilant>
        <p>Sauvegardes : quand la base de données est hébergée sur le serveur de GameNight, elle y est sauvegardée chaque nuit, et chaque sauvegarde est conservée 30 jours puis effacée (plus longtemps seulement si la sauvegarde tombe en panne, le temps de la réparer). Après la suppression de ton compte, tes données peuvent donc encore s’y trouver pendant ce délai.</p>
        <p>Aucune donnée n’est vendue. Aucun outil de mesure d’audience ni de publicité n’est intégré à l’application.</p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Destinataires et sous-traitants</h2>
        <p>Tes données sont visibles des membres de ton serveur selon les réglages de chaque fonction, et des administrateurs. Elles sont traitées par :</p>
        <Defilant nom="Tableau des sous-traitants">
          <table>
            <thead><tr><th>Prestataire</th><th>Rôle</th><th>Localisation</th></tr></thead>
            <tbody>
              <tr><td>Vercel Inc.</td><td>Hébergement de l’application, journaux, stockage de fichiers</td><td>Société américaine ; fonctions déployées à Francfort ; fichiers (bannières, galerie) servis par le réseau mondial de Vercel, y compris hors Union européenne</td></tr>
              <tr><td>Neon, LLC (groupe Databricks)</td><td>Base de données PostgreSQL</td><td>Société américaine ; base hébergée à Francfort</td></tr>
              <tr><td>Discord Inc.</td><td>Connexion, bot, messages privés</td><td>États-Unis</td></tr>
              <tr><td>Valve (Steam)</td><td>Liaison facultative d’un compte Steam, temps de jeu</td><td>États-Unis</td></tr>
              <tr><td>IGDB (Twitch), DeepL, GamerPower</td><td>Catalogue de jeux, traduction de descriptions de jeux, offres gratuites</td><td>Aucun texte de membre n’est envoyé à DeepL</td></tr>
              <tr><td>Google (YouTube)</td><td>Bandes-annonces intégrées sur les fiches jeu : ton adresse IP est transmise à l’affichage de la vidéo</td><td>États-Unis</td></tr>
              <tr><td>Hébergeurs d’images de bannière (Klipy, Tenor, Giphy, Imgur, Discord)</td><td>Ton navigateur charge l’image depuis leur serveur</td><td>Variable</td></tr>
            </tbody>
          </table>
        </Defilant>
        <p>Transferts hors Union européenne : Vercel, Neon (via Databricks), Discord, Valve et Google sont certifiés au cadre de protection des données UE–États-Unis (Data Privacy Framework), d’après la liste officielle consultée le 22 novembre 2026 sur dataprivacyframework.gov. IGDB, DeepL et GamerPower ne reçoivent aucune donnée de compte : seulement des requêtes sur les jeux.</p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Cookies et stockage local</h2>
        <p>
          GameNight n’utilise que des cookies strictement nécessaires au service que tu demandes (connexion, sécurité, liaison Steam) et des préférences d’affichage
          gardées dans ton navigateur. Aucun ne sert à la publicité, à la mesure d’audience ou au suivi : aucun bandeau de consentement n’est donc nécessaire.
          Sur une connexion sécurisée (https), les noms des cookies de connexion portent le préfixe `__Secure-` ou `__Host-`.
        </p>
        <Defilant nom="Tableau des cookies">
          <table>
            <thead><tr><th>Nom</th><th>Rôle</th><th>Durée</th></tr></thead>
            <tbody>
              <tr><td><code>authjs.session-token</code></td><td>Connexion Auth.js : ta session (jeton signé, illisible par les scripts de la page).</td><td>Jusqu’à 30 jours, ou ta déconnexion.</td></tr>
              <tr><td><code>authjs.csrf-token</code></td><td>Connexion Auth.js : protection contre les requêtes frauduleuses.</td><td>Durée de la session du navigateur.</td></tr>
              <tr><td><code>authjs.callback-url</code></td><td>Connexion Auth.js : page où te ramener après la connexion.</td><td>Durée de la session du navigateur.</td></tr>
              <tr><td><code>authjs.state</code>, <code>authjs.pkce.code_verifier</code></td><td>Échange avec Discord pendant la connexion (vérifie que le retour vient bien de ta demande).</td><td>Quelques minutes, supprimés dès la connexion terminée.</td></tr>
              <tr><td><code>steam_link_state</code></td><td>Cookie temporaire de liaison Steam : vérifie que le retour de Steam correspond à ta demande, sur <code>/api/steam</code> uniquement.</td><td>10 minutes, supprimé dès la liaison terminée.</td></tr>
              {isNewDesignEnabled() && <tr><td><code>{APPEARANCE_COOKIE}</code></td><td>Tes préférences d’affichage : mode clair ou sombre et couleur du site.</td><td>1 an après ton dernier changement.</td></tr>}
              {isAppThemesEnabled() && <tr><td><code>{APP_STYLE_COOKIE}</code></td><td>Tes choix de pack de thème, de barre d’XP et d’animation de victoire.</td><td>1 an après ton dernier changement.</td></tr>}
            </tbody>
          </table>
        </Defilant>
        <p>Stockage local de ton navigateur (jamais envoyé à nos serveurs) :</p>
        <Defilant nom="Tableau du stockage local">
          <table>
            <thead><tr><th>Clé</th><th>Rôle</th><th>Durée</th></tr></thead>
            <tbody>
              <tr><td><code>gamenight:ambient-motion</code> (localStorage)</td><td>Ta préférence pour le fond animé.</td><td>Jusqu’à ce que tu l’effaces.</td></tr>
              <tr><td><code>gamenight:cursor-trail-enabled</code> (localStorage)</td><td>Ta préférence pour la traînée de curseur.</td><td>Jusqu’à ce que tu l’effaces.</td></tr>
              <tr><td><code>gamenight:booster-sound</code> et <code>gamenight:booster-shake</code> (localStorage)</td><td>Tes préférences de sons et de secousses à l’ouverture des boosters.</td><td>Jusqu’à ce que tu les effaces.</td></tr>
              {isBoosterSpectacleEnabled() && <tr><td><code>gamenight:booster-anim</code> (localStorage)</td><td>Ta préférence pour l’animation d’ouverture des boosters.</td><td>Jusqu’à ce que tu l’effaces.</td></tr>}
              <tr><td><code>gn:onboarding-snooze:&lt;ton identifiant&gt;</code> (localStorage)</td><td>Se souvient que tu as choisi « Plus tard » sur le rappel de profil.</td><td>3 jours, ou jusqu’à ce que tu l’effaces.</td></tr>
            </tbody>
          </table>
        </Defilant>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Tes droits</h2>
        <p>
          Tu peux demander l’accès à tes données, leur rectification, leur effacement, leur portabilité, la limitation ou l’opposition à un traitement, et retirer un
          consentement. Écris à <LegalEmail email={config.contactEmail} label={config.publisher} /> ; réponse sous un mois.
          {deletionOpen
            ? " Tu peux aussi exporter tes données et supprimer ton compte toi-même depuis les paramètres de ton profil."
            : " L’export et la suppression en libre-service ne sont pas encore disponibles : la demande se fait par e-mail."}
        </p>
        <p>Si tu estimes que tes droits ne sont pas respectés, tu peux saisir la CNIL (<a href="https://www.cnil.fr" className="text-accent underline underline-offset-2">cnil.fr</a>).</p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Âge minimum</h2>
        <p>Âge minimum : <LegalValue value={config.minAge ? `${config.minAge} ans` : null} />. Discord exige lui-même un âge minimum de 13 ans.</p>
      </section>
      <section className="flex flex-col gap-2">
        <h2>Contenu illicite</h2>
        <p>Pour signaler un contenu illicite, voir les <Link href="/mentions-legales" className="text-accent underline underline-offset-2">mentions légales</Link>.</p>
      </section>
    </LegalPage>
  );
}
