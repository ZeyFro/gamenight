"use client";

import { useEffect, useState } from "react";
import { DiscordSDK } from "@discord/embedded-app-sdk";
import { plural } from "@/lib/plural";

type Game = { id: string; name: string; coverUrl: string | null; votes: number };
type TodaySession = { id: string; title: string; time: string; gameName: string | null; registeredPlayers: number };
type Payload = { games: Game[]; selectedGameId: string | null; todaySession: TodaySession | null };

export default function Activity() {
  const [instanceId, setInstanceId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [payload, setPayload] = useState<Payload | null>(null);
  const [message, setMessage] = useState("Connexion à Discord…");
  const clientId = process.env.NEXT_PUBLIC_DISCORD_ACTIVITY_CLIENT_ID;

  useEffect(() => {
    let active = true;
    if (!clientId) return;
    const sdk = new DiscordSDK(clientId);
    void sdk.ready().then(async () => {
      const authorization = await sdk.commands.authorize({ client_id: clientId, scope: ["identify"] });
      const tokenResponse = await fetch("/api/discord/activity/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: authorization.code }) });
      if (!tokenResponse.ok) throw new Error("authorization_failed");
      const tokenPayload = await tokenResponse.json() as { accessToken: string };
      await sdk.commands.authenticate({ access_token: tokenPayload.accessToken });
      if (active) { setAccessToken(tokenPayload.accessToken); setInstanceId(sdk.instanceId); setMessage(""); }
    }).catch(() => { if (active) setMessage("Autorisation Discord requise. Vérifie aussi que ton compte Discord est lié à GameNight."); });
    return () => { active = false; };
  }, [clientId]);

  useEffect(() => {
    if (!instanceId) return;
    void fetch("/api/discord/activity/votes", { cache: "no-store", headers: { "x-discord-activity-instance": instanceId, Authorization: `Bearer ${accessToken}` } })
      .then(async (response) => { if (!response.ok) throw new Error(); return response.json() as Promise<Payload>; })
      .then(setPayload).catch(() => setMessage("Connecte-toi à GameNight dans Discord pour participer."));
  }, [instanceId, accessToken]);

  async function vote(gameId: string) {
    if (!payload?.todaySession) return;
    const response = await fetch("/api/discord/activity/votes", { method: "POST", headers: { "Content-Type": "application/json", "x-discord-activity-instance": instanceId, Authorization: `Bearer ${accessToken}` }, body: JSON.stringify({ gameId, sessionId: payload.todaySession.id }) });
    if (!response.ok) { setMessage("Vote indisponible. Vérifie ta connexion GameNight."); return; }
    setPayload((current) => current ? { ...current, selectedGameId: gameId, games: current.games.map((game) => ({ ...game, votes: game.votes + (game.id === gameId ? 1 : 0) - (game.id === current.selectedGameId ? 1 : 0) })) } : current);
  }

  const statusMessage = clientId ? message : "L’identifiant de l’application Discord n’est pas configuré.";
  return <main className="mx-auto max-w-3xl p-6 text-white"><h1 className="mb-2 text-2xl font-bold">Quel jeu coop ce soir ?</h1><p className="mb-5 text-sm opacity-75">Vote dans cette instance Discord. Les votes expirent après 24 heures.</p>{statusMessage && <p role="status" className="mb-4">{statusMessage}</p>}{payload && <section aria-labelledby="soiree-du-jour" className="mb-6 rounded-xl border border-white/20 p-4"><h2 id="soiree-du-jour" className="text-sm uppercase tracking-wide opacity-75">La soirée du jour</h2>{payload.todaySession ? <><p className="mt-1 text-lg font-semibold">{payload.todaySession.title}</p><dl className="mt-2 grid gap-2 text-sm sm:grid-cols-3"><div><dt className="opacity-75">Heure</dt><dd>{payload.todaySession.time}</dd></div><div><dt className="opacity-75">Jeu retenu</dt><dd>{payload.todaySession.gameName ?? "Pas encore choisi"}</dd></div><div><dt className="opacity-75">Joueurs inscrits</dt><dd>{payload.todaySession.registeredPlayers}</dd></div></dl></> : <p className="mt-1 text-sm opacity-75">Aucune soirée prévue aujourd’hui.</p>}</section>}<ul className="grid gap-3 sm:grid-cols-2">{payload?.games.map((game) => <li key={game.id}><button type="button" onClick={() => void vote(game.id)} className="flex w-full items-center justify-between rounded-xl border border-white/20 p-4 text-left hover:bg-white/10" aria-pressed={payload.selectedGameId === game.id}><span>{game.name}{payload.selectedGameId === game.id ? " · ton choix" : ""}</span><span>{game.votes} {plural(game.votes, "vote")}</span></button></li>)}</ul>{payload?.todaySession && payload.games.length === 0 && <p>Aucun jeu coop disponible pour le moment.</p>}</main>;
}
