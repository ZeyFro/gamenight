import { z } from "zod";

// Zod 4 probes eval support with `new Function("")` on its first object parse.
// The exception is caught, but Chromium still emits a CSP `script-src` violation.
// Disable schema JIT before application code runs; interpreted parsing preserves
// validation behavior without requiring `unsafe-eval`.
z.config({ jitless: true });
