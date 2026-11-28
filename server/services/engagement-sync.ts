/**
 * Engagement Sync Service — v3.11 WS3
 *
 * Bidirectional synchronization between RTPI's operations table
 * and nexus-harness's engagements table in the intel database.
 *
 * RTPI is source of truth for operation metadata (name, owner, scope).
 * Nexus-harness is source of truth for execution state (phase, findings).
 * They share engagement_id as the correlation key.
 *
 * Sync strategy: periodic polling with synced_at watermark.
 * Future: PostgreSQL LISTEN/NOTIFY for real-time push.
 */

import { db } from "../db";
import { operations } from "@shared/schema";
import { eq, gt, isNotNull } from "drizzle-orm";
import { createLogger } from "../lib/logger";
import { readFeatureFlags } from "@shared/feature-flags";

const log = createLogger("engagement-sync");

let intelSql: ReturnType<typeof import("postgres").default> | null = null;
let syncTimer: ReturnType<typeof setInterval> | null = null;
let lastSyncAt = new Date(0);

function getIntelClient() {
  if (!intelSql) {
    const url = process.env.NEXUS_INTEL_DATABASE_URL;
    if (!url) throw new Error("NEXUS_INTEL_DATABASE_URL not configured");
    const postgres = require("postgres") as typeof import("postgres").default;
    intelSql = postgres(url, { max: 3, idle_timeout: 60 });
  }
  return intelSql;
}

// ---------------------------------------------------------------------------
// Sync harness engagement state → RTPI operations
// ---------------------------------------------------------------------------

async function pullHarnessState(): Promise<void> {
  try {
    const sql = getIntelClient();
    const changed = await sql`
      SELECT id, current_phase, scope_targets, status, updated_at
      FROM engagements
      WHERE updated_at > ${lastSyncAt}
      ORDER BY updated_at ASC
      LIMIT 50
    `;

    if (changed.length === 0) return;

    for (const eng of changed) {
      try {
        const matching = await db
          .select({ id: operations.id })
          .from(operations)
          .where(eq(operations.harnessEngagementId, eng.id))
          .limit(1);

        if (matching.length > 0) {
          await db
            .update(operations)
            .set({
              metadata: {
                harnessPhase: eng.current_phase,
                harnessScope: eng.scope_targets,
                harnessStatus: eng.status,
                harnessSyncedAt: new Date().toISOString(),
              },
            })
            .where(eq(operations.id, matching[0].id));
        }
      } catch (err) {
        log.warn(`Failed to sync engagement ${eng.id}: ${err}`);
      }
    }

    lastSyncAt = new Date(changed[changed.length - 1].updated_at);
    log.debug(`Synced ${changed.length} engagement state changes from harness`);
  } catch (err) {
    log.warn(`Engagement pull failed: ${err}`);
  }
}

// ---------------------------------------------------------------------------
// Push RTPI operation → harness engagement
// ---------------------------------------------------------------------------

export async function pushOperationToHarness(operationId: number, engagementId: string): Promise<void> {
  try {
    const sql = getIntelClient();
    const [op] = await db
      .select()
      .from(operations)
      .where(eq(operations.id, operationId))
      .limit(1);

    if (!op) return;

    await sql`
      INSERT INTO engagements (id, current_phase, scope_targets, status, started_at, updated_at)
      VALUES (
        ${engagementId},
        'planning',
        ${sql.array(op.scopeTargets || [])},
        ${JSON.stringify({ rtpiOperationId: operationId, name: op.name, status: op.status })}::jsonb,
        NOW(),
        NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        scope_targets = EXCLUDED.scope_targets,
        status = EXCLUDED.status,
        updated_at = NOW()
    `;

    await db
      .update(operations)
      .set({ harnessEngagementId: engagementId })
      .where(eq(operations.id, operationId));

    log.info(`Pushed operation ${operationId} → harness engagement ${engagementId}`);
  } catch (err) {
    log.error(`Failed to push operation to harness: ${err}`);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Import harness findings → RTPI targets/vulnerabilities
// ---------------------------------------------------------------------------

export async function importFindings(engagementId: string, findings: any[]): Promise<number> {
  let imported = 0;
  for (const finding of findings) {
    try {
      // TODO: Map finding fields to RTPI target/vulnerability schema
      // and insert via Drizzle ORM. This depends on the exact finding
      // format emitted by the harness PostToolUse hooks.
      imported++;
    } catch (err) {
      log.warn(`Failed to import finding: ${err}`);
    }
  }
  return imported;
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

export function startSync(intervalMs = 10_000): void {
  if (syncTimer) return;

  if (!readFeatureFlags(process.env).ferryBridge) {
    log.info("Engagement sync disabled (FF_FERRY_BRIDGE=false)");
    return;
  }

  if (!process.env.NEXUS_INTEL_DATABASE_URL) {
    log.info("Engagement sync skipped (NEXUS_INTEL_DATABASE_URL not set)");
    return;
  }

  syncTimer = setInterval(pullHarnessState, intervalMs);
  log.info(`Engagement sync started (${intervalMs}ms interval)`);
}

export function stopSync(): void {
  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimer = null;
  }
  if (intelSql) {
    intelSql.end();
    intelSql = null;
  }
}

export const engagementSync = {
  startSync,
  stopSync,
  pushOperationToHarness,
  importFindings,
};
