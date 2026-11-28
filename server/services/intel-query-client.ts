/**
 * Intel Query Client — v3.11 WS3
 *
 * Read-only SQL client for the nexus_intel pgvector database (port 5437).
 * Provides typed queries against the 19 intelligence store tables for
 * surfacing tool effectiveness, technique correlation, MCP reliability,
 * and systemic insights to the RTPI frontend.
 */

import postgres from "postgres";
import { createLogger } from "../lib/logger";
const log = createLogger("intel-query");

const INTEL_DB_URL = process.env.NEXUS_INTEL_DATABASE_URL;

let sql: ReturnType<typeof postgres> | null = null;

function getClient(): ReturnType<typeof postgres> {
  if (!sql) {
    if (!INTEL_DB_URL) {
      throw new IntelQueryError("NEXUS_INTEL_DATABASE_URL not configured");
    }
    sql = postgres(INTEL_DB_URL, {
      max: 5,
      idle_timeout: 60,
      connect_timeout: 10,
      transform: { undefined: null },
    });
  }
  return sql;
}

export class IntelQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IntelQueryError";
  }
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ToolRanking {
  tool_name: string;
  total_uses: number;
  success_rate: number;
  avg_duration_ms: number;
  avg_tokens: number;
}

export interface TechniqueMatch {
  engagement_id: string;
  technique_chain: string[];
  mitre_ids: string[];
  outcome: string;
  confidence: number;
  phase_name: string;
  recorded_at: string;
}

export interface McpHealthSummary {
  server_name: string;
  total_calls: number;
  success_rate_24h: number;
  p95_latency_ms: number;
}

export interface SystemicPattern {
  id: string;
  pattern_kind: string;
  occurrence_count: number;
  root_cause: string;
  preventive_rule: string;
  corrective_action: string;
  is_active: boolean;
  created_at: string;
}

export interface SessionMetrics {
  session_id: string;
  total_turns: number;
  total_model_calls: number;
  total_tool_calls: number;
  total_tool_errors: number;
  total_prompt_tokens: number;
  total_completion_tokens: number;
  success_rate: number;
  avg_duration_ms: number;
}

export interface EngagementState {
  id: string;
  current_phase: string;
  scope_targets: string[];
  status: Record<string, unknown>;
  started_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface SwarmRecord {
  id: string;
  engagement_id: string | null;
  prompt: string;
  closed: boolean;
  round_count: number;
  final_score: number | null;
  solution: string | null;
  created_at: string;
}

export interface AntiPatternRecord {
  id: string;
  kind: string;
  severity: string;
  description: string;
  action: string;
  recurrence_count: number;
  detected_at: string;
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export async function getToolEffectiveness(taskType?: string): Promise<ToolRanking[]> {
  const db = getClient();
  const where = taskType ? db`AND task_type = ${taskType}` : db``;
  return db`
    SELECT
      tool_name,
      COUNT(*)::int AS total_uses,
      AVG(CASE WHEN success THEN 1.0 ELSE 0.0 END)::float AS success_rate,
      AVG(duration_ms)::float AS avg_duration_ms,
      AVG(COALESCE(tokens_consumed, 0))::float AS avg_tokens
    FROM tool_outcomes
    WHERE recorded_at >= NOW() - INTERVAL '30 days' ${where}
    GROUP BY tool_name
    ORDER BY success_rate DESC, total_uses DESC
    LIMIT 50
  `;
}

export async function getTechniqueCorrelation(engagementId?: string): Promise<TechniqueMatch[]> {
  const db = getClient();
  if (engagementId) {
    return db`
      SELECT engagement_id, technique_chain, mitre_ids, outcome, confidence, phase_name, recorded_at
      FROM technique_outcomes
      WHERE engagement_id = ${engagementId}
      ORDER BY recorded_at DESC
      LIMIT 100
    `;
  }
  return db`
    SELECT engagement_id, technique_chain, mitre_ids, outcome, confidence, phase_name, recorded_at
    FROM technique_outcomes
    ORDER BY recorded_at DESC
    LIMIT 100
  `;
}

export async function getMcpReliability(): Promise<McpHealthSummary[]> {
  const db = getClient();
  try {
    await db`REFRESH MATERIALIZED VIEW CONCURRENTLY mcp_reliability`;
  } catch {
    // materialized view might not exist or be empty
  }
  return db`
    SELECT server_name, total_calls::int, success_rate_24h::float, p95_latency_ms::float
    FROM mcp_reliability
    ORDER BY success_rate_24h ASC
  `;
}

export async function getSystemicInsights(activeOnly = true): Promise<SystemicPattern[]> {
  const db = getClient();
  const where = activeOnly ? db`WHERE is_active = true` : db``;
  return db`
    SELECT id, pattern_kind, occurrence_count, root_cause, preventive_rule, corrective_action, is_active, created_at
    FROM systemic_insights
    ${where}
    ORDER BY occurrence_count DESC
    LIMIT 50
  `;
}

export async function getSessionMetrics(sessionId?: string): Promise<SessionMetrics[]> {
  const db = getClient();
  const where = sessionId ? db`WHERE session_id = ${sessionId}` : db``;
  return db`
    SELECT
      session_id,
      COUNT(*)::int AS total_turns,
      SUM(model_calls)::int AS total_model_calls,
      SUM(tool_calls)::int AS total_tool_calls,
      SUM(tool_errors)::int AS total_tool_errors,
      SUM(prompt_tokens)::int AS total_prompt_tokens,
      SUM(completion_tokens)::int AS total_completion_tokens,
      AVG(CASE WHEN success THEN 1.0 ELSE 0.0 END)::float AS success_rate,
      AVG(duration_ms)::float AS avg_duration_ms
    FROM turn_metrics
    ${where}
    GROUP BY session_id
    ORDER BY MAX(started_at) DESC
    LIMIT 50
  `;
}

export async function getEngagementState(id?: string): Promise<EngagementState[]> {
  const db = getClient();
  if (id) {
    return db`SELECT * FROM engagements WHERE id = ${id}`;
  }
  return db`SELECT * FROM engagements ORDER BY updated_at DESC LIMIT 50`;
}

export async function getSwarmHistory(limit = 20): Promise<SwarmRecord[]> {
  const db = getClient();
  return db`
    SELECT id, engagement_id, prompt, closed, round_count, final_score, solution, created_at
    FROM swarm_transcripts
    ORDER BY created_at DESC
    LIMIT ${limit}
  `;
}

export async function getAntiPatternViolations(): Promise<AntiPatternRecord[]> {
  const db = getClient();
  return db`
    SELECT id, kind, severity, description, action, recurrence_count, detected_at
    FROM anti_pattern_violations
    ORDER BY detected_at DESC
    LIMIT 100
  `;
}

export async function checkConnection(): Promise<boolean> {
  try {
    const db = getClient();
    await db`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export const intelQueryClient = {
  getToolEffectiveness,
  getTechniqueCorrelation,
  getMcpReliability,
  getSystemicInsights,
  getSessionMetrics,
  getEngagementState,
  getSwarmHistory,
  getAntiPatternViolations,
  checkConnection,
};
