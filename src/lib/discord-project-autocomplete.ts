import { z } from "zod";
import { listProjectAutocompleteCandidates, type ProjectAutocompleteMode } from "@/lib/projects";
import { resolveProjectCommandContext } from "@/lib/discord-project-command";

const snowflake = z.string().regex(/^[0-9]{16,20}$/);
const schema = z.object({
  type: z.literal(4), application_id: snowflake, guild_id: snowflake.optional(),
  member: z.object({ user: z.object({ id: snowflake }).optional() }).optional(), user: z.object({ id: snowflake }).optional(),
  data: z.object({ name: z.literal("projet"), options: z.array(z.object({
    name: z.string().min(1).max(40), options: z.array(z.object({ name: z.string().min(1).max(40), value: z.union([z.string(), z.number()]).optional(), focused: z.boolean().optional() })).max(6).optional(),
  })).max(1).optional() }),
});
const empty = { status: 200 as const, body: { type: 8, data: { choices: [] } } };

export async function buildProjectAutocompleteResponse(body: unknown, timestamp: string | null) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) return { status: 400 as const };
  const interaction = parsed.data;
  const seconds = Number(timestamp);
  if (!timestamp || !Number.isFinite(seconds) || Math.abs(Date.now() / 1000 - seconds) > 300 || interaction.application_id !== process.env.DISCORD_CLIENT_ID) return { status: 400 as const };
  const sub = interaction.data.options?.[0];
  if (sub?.name !== "voir" && sub?.name !== "rejoindre" && sub?.name !== "quitter") return { status: 400 as const };
  if (!interaction.guild_id) return { status: 400 as const };
  const discordId = interaction.member?.user?.id ?? interaction.user?.id;
  if (!discordId) return { status: 400 as const };
  const context = await resolveProjectCommandContext(interaction.guild_id, discordId);
  if (!context.ok) return empty;
  const queryValue = sub.options?.find((option) => option.name === "projet" && option.focused)?.value;
  const query = typeof queryValue === "string" ? queryValue : "";
  const mode: ProjectAutocompleteMode = sub.name;
  const candidates = await listProjectAutocompleteCandidates(context.userId, context.communityId, mode, query);
  return {
    status: 200 as const,
    body: { type: 8, data: { choices: candidates.slice(0, 25).map((project) => ({
      name: `${project.name}${project.gameName ? ` · ${project.gameName}` : ""}${project.maxEntries ? ` · ${project.acceptedCount}/${project.maxEntries}` : ""}`.slice(0, 100),
      value: project.id,
    })) } },
  };
}
