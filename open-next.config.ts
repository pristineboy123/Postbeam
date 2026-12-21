import { defineCloudflareConfig } from "@opennextjs/cloudflare";

/**
 * OpenNext Cloudflare adapter config.
 *
 * This converts the Next.js build into a Cloudflare Worker
 * (`.open-next/worker.js` + static assets), so Postbeam can
 * run on Cloudflare — including future API routes such as
 * the YouTube OAuth callback — instead of needing a
 * traditional Node.js server.
 *
 * Build + deploy: `npm run deploy`
 * Local Worker preview: `npm run preview`
 */
export default defineCloudflareConfig({});
