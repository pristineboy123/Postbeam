import { cleanupOrphanedStorage, deleteStored } from "./storage";
import {
  claimTerminalStoredPaths,
  listReferencedStoredPaths,
  recordStorageCleanup,
  tryAcquireStorageCleanupSlot,
} from "./scheduled";

/**
 * Automatic storage auto-delete.
 *
 * Keep rules (never deleted): scheduled pending, publishing, failed but
 * still retrying, and Facebook manual-share packages pending (kept until
 * shared/dismissed/30-day expiry). Drafts hold no stored file.
 * Delete rules: large video immediately (post record + small cover thumbnail stay) when a scheduled/Bulk post
 * finishes (posted, partially posted after retries, or finally failed),
 * Post-now staging right after the platform call, manual package on
 * resolution/expiry — plus this sweep for anything a crash/abandoned
 * upload left behind: finished-post files at any age, and unreferenced
 * staging/scheduled uploads older than 24h, in R2 and legacy Blob.
 */
export interface StorageCleanupResult {
  ran: boolean;
  terminalRemoved: number;
  orphanRemoved: number;
  freedBytes: number;
  scanned: number;
  providerErrors: string[];
  dryRun: boolean;
}

export async function runStorageCleanup(
  options: { force?: boolean; dryRun?: boolean } = {},
): Promise<StorageCleanupResult> {
  const dryRun = Boolean(options.dryRun);
  if (!options.force && !(await tryAcquireStorageCleanupSlot(6).catch(() => false))) {
    return { ran: false, terminalRemoved: 0, orphanRemoved: 0, freedBytes: 0, scanned: 0, providerErrors: [], dryRun };
  }
  // Finished posts first: detach + delete at any age (not in dry-run —
  // detaching is a write, so a dry run only reports orphan numbers).
  let terminalRemoved = 0;
  if (!dryRun) {
    const terminalPaths = await claimTerminalStoredPaths(50).catch(() => [] as string[]);
    for (const path of terminalPaths) {
      if (await deleteStored(path)) terminalRemoved += 1;
    }
  }
  const referenced = await listReferencedStoredPaths();
  const orphans = await cleanupOrphanedStorage(referenced, { minAgeHours: 24, dryRun });
  const result: StorageCleanupResult = {
    ran: true,
    terminalRemoved,
    orphanRemoved: orphans.removed,
    freedBytes: orphans.freedBytes,
    scanned: orphans.scanned,
    providerErrors: orphans.providerErrors,
    dryRun,
  };
  if (!dryRun) {
    await recordStorageCleanup(JSON.stringify({
      terminalRemoved,
      orphanRemoved: orphans.removed,
      freedBytes: orphans.freedBytes,
      scanned: orphans.scanned,
      providerErrors: orphans.providerErrors,
    }));
  }
  return result;
}
