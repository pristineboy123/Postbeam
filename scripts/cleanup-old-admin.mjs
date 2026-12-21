/**
 * cleanup-old-admin.mjs — runs automatically before `npm run dev`
 * and `npm run build` (predev/prebuild in package.json).
 *
 * Admin moved out of the member app into its own standalone
 * console at src/app/admin. When the updated zip is unzipped
 * over an older copy, the OLD folder src/app/(app)/admin is
 * left behind and Next.js refuses to start ("two parallel
 * pages"). This deletes that leftover automatically so the
 * owner never has to hunt for it.
 */
import { existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const oldAdmin = join(root, "src", "app", "(app)", "admin");
const newAdmin = join(root, "src", "app", "admin", "page.tsx");

if (existsSync(oldAdmin) && existsSync(newAdmin)) {
  rmSync(oldAdmin, { recursive: true, force: true });
  console.log(
    "[postbeam] Removed leftover old Admin folder (src/app/(app)/admin). Admin now lives in its standalone console at src/app/admin.",
  );
}

// The old preview-unlock hook was deleted when Admin became
// owner-email-only; a leftover copy breaks the type check
// (it imports exports owner.ts no longer has).
const staleUseOwner = join(root, "src", "lib", "useOwner.ts");
if (existsSync(staleUseOwner)) {
  rmSync(staleUseOwner, { force: true });
  console.log("[postbeam] Removed leftover src/lib/useOwner.ts.");
}
