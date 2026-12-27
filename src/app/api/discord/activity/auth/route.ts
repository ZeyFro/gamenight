import { externalSignal } from "@/lib/external-timeout";
import { NextResponse } from "next/server";
import { isAllowedActivityOrigin } from "@/lib/discord-activity-origin";
import { pauseResponse } from "@/lib/read-only";
import { requestOrigin } from "@/lib/app-url";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const paused = pauseResponse();
  if (paused) return paused;
  if (process.env.DISCORD_GAME_VOTE_ACTIVITY_ENABLED !== "true") return NextResponse.json({ error: "unavailable" }, { status: 404 });
  const appOrigin = requestOrigin(request);
  const clientId = process.env.DISCORD_CLIENT_ID?.trim();
  // Dans l'Activity la page est servie depuis <id>.discordsays.com : l'en-tête Origin n'est donc PAS celui de l'application.
  if (!isAllowedActivityOrigin(request.headers.get("origin"), { appOrigin, clientId })) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const clientSecret = process.env.DISCORD_CLIENT_SECRET?.trim();
  const redirectUri = process.env.DISCORD_ACTIVITY_REDIRECT_URI?.trim();
  if (!clientId || !clientSecret || !redirectUri) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  let code = "";
  try {
    const body: unknown = await request.json();
    if (typeof body === "object" && body !== null && "code" in body && typeof body.code === "string") code = body.code;
  } catch { /* invalid body handled below */ }
  if (!code || code.length > 4096) return NextResponse.json({ error: "invalid_code" }, { status: 400 });
  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { Authorization: `Basic ${credentials}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri }),
    cache: "no-store",
    signal: externalSignal(),
  });
  if (!tokenResponse.ok) return NextResponse.json({ error: "authorization_failed" }, { status: 401 });
  const tokenBody: unknown = await tokenResponse.json();
  const accessToken = typeof tokenBody === "object" && tokenBody !== null && "access_token" in tokenBody && typeof tokenBody.access_token === "string" ? tokenBody.access_token : "";
  if (!accessToken) return NextResponse.json({ error: "authorization_failed" }, { status: 401 });
  return NextResponse.json({ accessToken }, { headers: { "Cache-Control": "no-store" } });
}
