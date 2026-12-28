import { spawnSync } from "node:child_process";

// SAFETY: builds must never change the production database schema.
// Production migrations require a separate, explicitly approved operation
// after a verified backup and review of pending migrations (#325, #329).
// This applies equally to Vercel preview and production deployments.
const steps = [
  ["node_modules/prisma/build/index.js", "generate"],
  // Garde de lecture seule : en Production, refuse le build si le code attend un schéma que la base n'a pas encore.
  ["scripts/assert-migrations-applied.mjs"],
  ["node_modules/next/dist/bin/next", "build"],
];

// Le typage de next build (projet et tests) dépasse le tas par défaut de Node (environ 4 Go), y compris sur Vercel.
const env = { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --max-old-space-size=6144`.trim() };

for (const args of steps) {
  const result = spawnSync(process.execPath, args, { stdio: "inherit", env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
