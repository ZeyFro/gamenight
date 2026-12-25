import { Fragment } from "react";
import type { DiscordEmbed } from "@/lib/discord";

/** Encart comme Discord l'affiche : gras et liens. */
export function DiscordEmbedPreview({ embed }: { embed: Pick<DiscordEmbed, "title" | "description"> }) {
  return (
    <div className="rounded-lg border-l-4 border-accent bg-background p-4 text-sm text-foreground">
      <p className="font-semibold">{embed.title}</p>
      <p className="mt-2 leading-relaxed whitespace-pre-line">
        {(embed.description ?? "").split(/(\*\*[^*]+\*\*|https:\/\/\S+)/).map((part, index) =>
          part.startsWith("**") ? <strong key={index}>{part.slice(2, -2)}</strong>
            : part.startsWith("https://") ? <a key={index} href={part} className="break-all text-accent underline underline-offset-4">{part}</a>
              : <Fragment key={index}>{part}</Fragment>)}
      </p>
    </div>
  );
}
