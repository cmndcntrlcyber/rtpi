/**
 * Harness MCP Client — v3.11 WS3
 *
 * HTTP client that speaks MCP JSON-RPC 2.0 to the nexus-harness
 * MCP HTTP/SSE server running inside the nexus-kali container on port 8888.
 * Provides typed wrappers for all 7 MCP tools.
 */

import { createLogger } from "../lib/logger";
const log = createLogger("harness-mcp-client");

const HARNESS_MCP_URL = process.env.NEXUS_HARNESS_MCP_URL || "http://localhost:8888";
const HARNESS_MCP_TOKEN = process.env.NEXUS_MCP_BEARER_TOKEN || "";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SessionMeta {
  id: string;
  title?: string;
  engagement?: string;
  context?: string;
  status: "active" | "suspended" | "completed" | "abandoned";
  turn_count: number;
  total_tokens: number;
  tools_used: string[];
  last_task_summary?: string;
  created_at: number;
  updated_at: number;
  suspended_at?: number;
}

export interface HarnessTool {
  name: string;
  description: string;
  read_only?: boolean;
}

export interface HarnessSkill {
  name: string;
  description: string;
  category?: string;
}

export interface ModelInfo {
  reasoning: string;
  execution: string;
  embedding: string;
  provider: string;
}

interface McpResponse<T = unknown> {
  jsonrpc: "2.0";
  id: number;
  result?: { content: Array<{ type: "text"; text: string }> };
  error?: { code: number; message: string };
}

// ---------------------------------------------------------------------------
// JSON-RPC transport
// ---------------------------------------------------------------------------

let requestId = 0;

async function mcpCall(toolName: string, args: Record<string, unknown> = {}): Promise<string> {
  const id = ++requestId;
  const url = `${HARNESS_MCP_URL}/mcp/message`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (HARNESS_MCP_TOKEN) {
    headers["Authorization"] = `Bearer ${HARNESS_MCP_TOKEN}`;
  }

  const body = JSON.stringify({
    jsonrpc: "2.0",
    id,
    method: "tools/call",
    params: { name: toolName, arguments: args },
  });

  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(60_000),
    });

    if (!res.ok) {
      throw new HarnessMcpError(`MCP HTTP ${res.status}: ${await res.text()}`, res.status);
    }

    const rpc = (await res.json()) as McpResponse;
    if (rpc.error) {
      throw new HarnessMcpError(`MCP error ${rpc.error.code}: ${rpc.error.message}`, rpc.error.code);
    }

    const textContent = rpc.result?.content?.find((c) => c.type === "text");
    return textContent?.text || "";
  } catch (err) {
    if (err instanceof HarnessMcpError) throw err;
    throw new HarnessMcpError(
      `Harness MCP unreachable at ${HARNESS_MCP_URL}: ${(err as Error).message}`,
      0,
    );
  }
}

export class HarnessMcpError extends Error {
  constructor(message: string, public readonly code: number) {
    super(message);
    this.name = "HarnessMcpError";
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function runTask(task: string, mode?: string): Promise<string> {
  log.info(`[mcp] runTask mode=${mode || "default"} task=${task.slice(0, 100)}`);
  const args: Record<string, unknown> = { task };
  if (mode) args.mode = mode;
  return mcpCall("nexus_run_task", args);
}

export async function listSessions(engagement?: string): Promise<SessionMeta[]> {
  const args: Record<string, unknown> = {};
  if (engagement) args.engagement = engagement;
  const text = await mcpCall("nexus_session_list", args);
  try {
    return JSON.parse(text);
  } catch {
    return [];
  }
}

export async function getSessionInfo(id: string): Promise<SessionMeta | null> {
  try {
    const text = await mcpCall("nexus_session_info", { id });
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function listTools(): Promise<HarnessTool[]> {
  const text = await mcpCall("nexus_tools_list");
  try {
    return JSON.parse(text);
  } catch {
    return [];
  }
}

export async function listSkills(): Promise<HarnessSkill[]> {
  const text = await mcpCall("nexus_skills_list");
  try {
    return JSON.parse(text);
  } catch {
    return [];
  }
}

export async function readSkill(name: string): Promise<string> {
  return mcpCall("nexus_skills_read", { name });
}

export async function getModels(): Promise<ModelInfo | null> {
  try {
    const text = await mcpCall("nexus_models");
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function checkHealth(): Promise<{ status: string; transport: string; version?: string }> {
  const url = `${HARNESS_MCP_URL}/mcp/health`;
  const headers: Record<string, string> = {};
  if (HARNESS_MCP_TOKEN) {
    headers["Authorization"] = `Bearer ${HARNESS_MCP_TOKEN}`;
  }
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(5_000) });
  if (!res.ok) throw new HarnessMcpError(`MCP health check failed: ${res.status}`, res.status);
  return res.json();
}

export function isAvailable(): boolean {
  return !!HARNESS_MCP_URL;
}

export const harnessMcpClient = {
  runTask,
  listSessions,
  getSessionInfo,
  listTools,
  listSkills,
  readSkill,
  getModels,
  checkHealth,
  isAvailable,
};
