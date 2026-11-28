/**
 * Ferry Client — v3.11 WS3
 *
 * Typed HTTP client for the rust-nexus REST ferry gateway.
 * Calls the axum gateway on port 9100 (co-hosted with /metrics).
 * All 17 ferry endpoints are covered.
 *
 * Connection pooling via http.Agent prevents ephemeral port exhaustion
 * from sustained polling (useFerry 30s cycle × 3 concurrent requests).
 */

import { Agent as HttpAgent } from 'http';
import { Agent as HttpsAgent } from 'https';
import { createLogger } from '../lib/logger';
const log = createLogger('ferry-client');

const FERRY_URL = process.env.NEXUS_FERRY_URL || 'http://127.0.0.1:9100';
const isHttps = FERRY_URL.startsWith('https');
const ferryAgent = isHttps
  ? new HttpsAgent({ keepAlive: true, maxSockets: 10, keepAliveMsecs: 30_000 })
  : new HttpAgent({ keepAlive: true, maxSockets: 10, keepAliveMsecs: 30_000 });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FerryTaskRequest {
  task_id: string;
  tool_name: string;
  json_arguments: string;
  session_id?: string;
  target_agent_id?: string;
}

export interface FerryTaskResult {
  task_id: string;
  output: string;
  is_error: boolean;
  execution_duration_ms: number;
  bytes_sent: number;
  bytes_recv: number;
  commands_run: number;
}

export interface FerryAgent {
  peer_id: string;
  os: string;
  version: string;
  tag: string;
  last_seen_unix: number;
}

export interface FerryAgentsResponse {
  agents: FerryAgent[];
}

export interface FerryAnomalyResponse {
  barometer: number;
  agent_attributions: Record<string, number>;
  throttling_active: boolean;
}

export interface FerryHealthResponse {
  status: string;
  server_name: string;
  version: string;
  agents_connected: number;
}

export interface FerryRateResponse {
  agent_id: string;
  multiplier: number;
}

export interface FerryChatRequest {
  message: string;
  mode?: 'org_llm' | 'operations' | 'harness';
  session_id?: string;
  model_override?: string;
  engagement_context?: {
    engagement_name?: string;
    phase?: string;
    scope?: string;
    findings_count?: number;
  };
}

export interface FerrySteerRequest {
  agent_id: string;
  action: 'pause' | 'resume' | 'redirect' | 'kill';
  instructions?: string;
}

export interface FerrySteerResponse {
  agent_id: string;
  acknowledged: boolean;
  previous_state?: string;
}

export interface FerryApprovalDecision {
  approval_id: string;
  approved: boolean;
  reason?: string;
}

export interface FerryTokenRequest {
  subject: string;
  ttl_seconds?: number;
}

export interface FerryTokenResponse {
  token: string;
  expires_at: number;
}

export interface FerryApprovalRequest {
  approval_id: string;
  tool: string;
  args: string[];
  reason: string;
  risk_level?: string;
  timeout_ms: number;
  requested_at: string;
}

export interface FerryApprovalQueueResponse {
  pending: FerryApprovalRequest[];
}

export interface FerryError {
  error: string;
  code: number;
}

// ---------------------------------------------------------------------------
// HTTP transport with connection pooling
// ---------------------------------------------------------------------------

async function ferryFetch<T>(path: string, options?: RequestInit & { timeout?: number }): Promise<T> {
  const url = `${FERRY_URL}${path}`;
  const timeout = options?.timeout ?? 10_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
      // @ts-expect-error — Node fetch supports agent via dispatcher
      dispatcher: ferryAgent,
    });
    if (!res.ok) {
      const body = await res.text();
      let parsed: FerryError | undefined;
      try { parsed = JSON.parse(body); } catch { /* not JSON */ }
      const msg = parsed?.error || body || `HTTP ${res.status}`;
      throw new FerryClientError(msg, res.status, parsed?.code);
    }
    return res.json() as Promise<T>;
  } catch (err) {
    if (err instanceof FerryClientError) throw err;
    const message = (err as Error).name === 'AbortError'
      ? `Ferry gateway timeout after ${timeout}ms at ${url}`
      : `Ferry gateway unreachable at ${FERRY_URL}: ${(err as Error).message}`;
    throw new FerryClientError(message, 0);
  } finally {
    clearTimeout(timer);
  }
}

async function ferryFetchRaw(path: string, options?: RequestInit & { timeout?: number }): Promise<Response> {
  const url = `${FERRY_URL}${path}`;
  const timeout = options?.timeout ?? 60_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
      // @ts-expect-error — Node fetch supports agent via dispatcher
      dispatcher: ferryAgent,
    });
    if (!res.ok) {
      const body = await res.text();
      throw new FerryClientError(body || `HTTP ${res.status}`, res.status);
    }
    return res;
  } catch (err) {
    if (err instanceof FerryClientError) throw err;
    throw new FerryClientError(
      `Ferry gateway unreachable at ${FERRY_URL}: ${(err as Error).message}`, 0,
    );
  } finally {
    clearTimeout(timer);
  }
}

export class FerryClientError extends Error {
  constructor(
    message: string,
    public readonly httpStatus: number,
    public readonly grpcCode?: number,
  ) {
    super(message);
    this.name = 'FerryClientError';
  }
}

// ---------------------------------------------------------------------------
// Public API — existing endpoints
// ---------------------------------------------------------------------------

export async function submitTask(req: FerryTaskRequest): Promise<FerryTaskResult> {
  log.info(`[ferry] submitTask tool=${req.tool_name} task=${req.task_id}`);
  return ferryFetch<FerryTaskResult>('/ferry/task', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export async function listAgents(): Promise<FerryAgentsResponse> {
  return ferryFetch<FerryAgentsResponse>('/ferry/agents');
}

export async function queryAnomaly(): Promise<FerryAnomalyResponse> {
  return ferryFetch<FerryAnomalyResponse>('/ferry/anomaly');
}

export async function checkHealth(): Promise<FerryHealthResponse> {
  return ferryFetch<FerryHealthResponse>('/ferry/health');
}

export async function submitTelemetry(snapshot: {
  window_start: number;
  window_end: number;
  node_features?: Record<string, { peer_id: string; message_count: number }>;
}): Promise<void> {
  await ferryFetch<void>('/ferry/telemetry', {
    method: 'POST',
    body: JSON.stringify(snapshot),
  });
}

export async function adjustRate(agentId: string): Promise<FerryRateResponse> {
  return ferryFetch<FerryRateResponse>('/ferry/rate-adjust', {
    method: 'POST',
    body: JSON.stringify({ agent_id: agentId }),
  });
}

// ---------------------------------------------------------------------------
// Public API — new endpoints (chat, steer, approve, token, SSE streams)
// ---------------------------------------------------------------------------

export async function steerAgent(req: FerrySteerRequest): Promise<FerrySteerResponse> {
  log.info(`[ferry] steerAgent agent=${req.agent_id} action=${req.action}`);
  return ferryFetch<FerrySteerResponse>('/ferry/steer', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export async function submitApproval(decision: FerryApprovalDecision): Promise<void> {
  log.info(`[ferry] submitApproval id=${decision.approval_id} approved=${decision.approved}`);
  await ferryFetch<void>('/ferry/approve', {
    method: 'POST',
    body: JSON.stringify(decision),
  });
}

export async function getApprovalQueue(): Promise<FerryApprovalQueueResponse> {
  return ferryFetch<FerryApprovalQueueResponse>('/ferry/approvals');
}

export async function issueToken(req: FerryTokenRequest): Promise<FerryTokenResponse> {
  return ferryFetch<FerryTokenResponse>('/ferry/token', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

/**
 * Submit a task with SSE streaming results.
 * Returns the raw Response so the caller can pipe the SSE stream.
 */
export async function submitTaskStream(req: FerryTaskRequest): Promise<Response> {
  log.info(`[ferry] submitTaskStream tool=${req.tool_name} task=${req.task_id}`);
  return ferryFetchRaw('/ferry/stream', {
    method: 'POST',
    body: JSON.stringify(req),
    timeout: 300_000,
  });
}

/**
 * Send a chat message with SSE streaming response.
 * Returns the raw Response so the caller can pipe the SSE stream.
 */
export async function streamChat(req: FerryChatRequest): Promise<Response> {
  log.info(`[ferry] streamChat mode=${req.mode || 'default'}`);
  return ferryFetchRaw('/ferry/chat', {
    method: 'POST',
    body: JSON.stringify(req),
    timeout: 120_000,
  });
}

/**
 * Build an SSE URL for GET-based ferry streams.
 * Use with EventSource on the RTPI server side (ferry-stream-bridge).
 */
export function sseUrl(path: string): string {
  return `${FERRY_URL}${path}`;
}

export function isAvailable(): boolean {
  return !!FERRY_URL;
}

export function destroyAgent(): void {
  ferryAgent.destroy();
}

export const ferryClient = {
  submitTask,
  submitTaskStream,
  streamChat,
  listAgents,
  queryAnomaly,
  checkHealth,
  submitTelemetry,
  adjustRate,
  steerAgent,
  submitApproval,
  getApprovalQueue,
  issueToken,
  sseUrl,
  isAvailable,
  destroyAgent,
};
