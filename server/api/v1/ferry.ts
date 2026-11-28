/**
 * Ferry Proxy API — v3.11 WS3
 *
 * Exposes all 17 ferry gateway endpoints to the RTPI frontend via
 * authenticated Express routes. Proxies to ferryClient methods that
 * call rust-nexus port 9100. SSE endpoints are piped as streaming
 * responses to the browser.
 */

import { Router, Request, Response } from "express";
import { ensureAuthenticated, ensureRole } from "../../auth/middleware";
import { ferryClient } from "../../services/ferry-client";
import { readFeatureFlags } from "@shared/feature-flags";
import { db } from "../../db";
import { ferryApprovalAudit } from "@shared/schema";
import { desc } from "drizzle-orm";
import { createLogger } from "../../lib/logger";

const log = createLogger("ferry-api");
const router = Router();
router.use(ensureAuthenticated);

// ---------------------------------------------------------------------------
// Helper: check feature flag
// ---------------------------------------------------------------------------

function ferryEnabled(): boolean {
  return readFeatureFlags(process.env).ferryBridge;
}

// ---------------------------------------------------------------------------
// Helper: SSE proxy — pipes a ferry SSE stream through to the Express response
// ---------------------------------------------------------------------------

async function proxySseGet(ferryPath: string, _req: Request, res: Response): Promise<void> {
  if (!ferryEnabled()) {
    res.status(400).json({ error: "FF_FERRY_BRIDGE is false" });
    return;
  }

  const url = ferryClient.sseUrl(ferryPath);
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
  });

  try {
    const upstream = await fetch(url, { signal: AbortSignal.timeout(300_000) });
    if (!upstream.ok || !upstream.body) {
      res.write(`data: ${JSON.stringify({ error: "Ferry upstream error" })}\n\n`);
      res.end();
      return;
    }
    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();

    const pump = async () => {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(decoder.decode(value, { stream: true }));
      }
    };

    req.on("close", () => reader.cancel());
    await pump();
  } catch (e) {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ error: (e as Error).message })}\n\n`);
    }
  } finally {
    if (!res.writableEnded) res.end();
  }
}

async function proxySsePost(ferryPath: string, req: Request, res: Response): Promise<void> {
  if (!ferryEnabled()) {
    res.status(400).json({ error: "FF_FERRY_BRIDGE is false" });
    return;
  }

  const url = ferryClient.sseUrl(ferryPath);
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
  });

  try {
    const upstream = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body),
      signal: AbortSignal.timeout(300_000),
    });
    if (!upstream.ok || !upstream.body) {
      res.write(`data: ${JSON.stringify({ error: "Ferry upstream error" })}\n\n`);
      res.end();
      return;
    }
    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();

    const pump = async () => {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(decoder.decode(value, { stream: true }));
      }
    };

    req.on("close", () => reader.cancel());
    await pump();
  } catch (e) {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ error: (e as Error).message })}\n\n`);
    }
  } finally {
    if (!res.writableEnded) res.end();
  }
}

// ---------------------------------------------------------------------------
// REST endpoints — existing
// ---------------------------------------------------------------------------

router.get("/health", async (_req, res) => {
  if (!ferryEnabled()) {
    return res.json({ status: "disabled", message: "FF_FERRY_BRIDGE is false" });
  }
  try {
    res.json(await ferryClient.checkHealth());
  } catch (e) {
    res.status(502).json({ status: "unreachable", error: (e as Error).message });
  }
});

router.get("/agents", async (_req, res) => {
  if (!ferryEnabled()) {
    return res.json({ agents: [] });
  }
  try {
    res.json(await ferryClient.listAgents());
  } catch (e) {
    res.status(502).json({ error: "Ferry unreachable", agents: [] });
  }
});

router.get("/anomaly", async (_req, res) => {
  if (!ferryEnabled()) {
    return res.json({ barometer: 0, agent_attributions: {}, throttling_active: false });
  }
  try {
    res.json(await ferryClient.queryAnomaly());
  } catch (e) {
    res.status(502).json({ error: "Ferry unreachable" });
  }
});

router.post("/rate-adjust", async (req, res) => {
  if (!ferryEnabled()) {
    return res.status(400).json({ error: "FF_FERRY_BRIDGE is false" });
  }
  try {
    res.json(await ferryClient.adjustRate(req.body.agent_id));
  } catch (e) {
    res.status(502).json({ error: "Ferry unreachable" });
  }
});

// ---------------------------------------------------------------------------
// REST endpoints — new
// ---------------------------------------------------------------------------

router.post("/task", ensureRole("admin", "operator"), async (req, res) => {
  if (!ferryEnabled()) {
    return res.status(400).json({ error: "FF_FERRY_BRIDGE is false" });
  }
  try {
    res.json(await ferryClient.submitTask(req.body));
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

router.post("/steer", ensureRole("admin", "operator"), async (req, res) => {
  if (!ferryEnabled()) {
    return res.status(400).json({ error: "FF_FERRY_BRIDGE is false" });
  }
  try {
    const result = await ferryClient.steerAgent(req.body);
    log.info(`[steer] agent=${req.body.agent_id} action=${req.body.action} ack=${result.acknowledged}`);
    res.json(result);
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

router.post("/approve", ensureRole("admin", "operator"), async (req, res) => {
  if (!ferryEnabled()) {
    return res.status(400).json({ error: "FF_FERRY_BRIDGE is false" });
  }
  try {
    await ferryClient.submitApproval(req.body);
    try {
      await db.insert(ferryApprovalAudit).values({
        approvalId: req.body.approval_id,
        approved: req.body.approved,
        reason: req.body.reason || null,
        decidedBy: (req.user as any)?.username || "unknown",
        decidedAt: new Date(),
      });
    } catch (dbErr) {
      log.warn(`Failed to record approval audit: ${dbErr}`);
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

router.post("/telemetry", async (req, res) => {
  if (!ferryEnabled()) {
    return res.status(400).json({ error: "FF_FERRY_BRIDGE is false" });
  }
  try {
    await ferryClient.submitTelemetry(req.body);
    res.status(202).json({ ok: true });
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

router.post("/token", ensureRole("admin"), async (req, res) => {
  if (!ferryEnabled()) {
    return res.status(400).json({ error: "FF_FERRY_BRIDGE is false" });
  }
  try {
    res.json(await ferryClient.issueToken(req.body));
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

// ---------------------------------------------------------------------------
// Approval audit trail (local DB query)
// ---------------------------------------------------------------------------

router.get("/approvals", async (_req, res) => {
  try {
    const approvals = await db
      .select()
      .from(ferryApprovalAudit)
      .orderBy(desc(ferryApprovalAudit.requestedAt))
      .limit(100);
    res.json({ approvals });
  } catch (e) {
    res.status(500).json({ error: "Failed to query approval audit trail" });
  }
});

router.get("/approvals/pending", async (_req, res) => {
  if (!ferryEnabled()) {
    return res.json({ pending: [] });
  }
  try {
    res.json(await ferryClient.getApprovalQueue());
  } catch (e) {
    res.status(502).json({ error: "Ferry unreachable", pending: [] });
  }
});

// ---------------------------------------------------------------------------
// SSE streaming endpoints
// ---------------------------------------------------------------------------

router.post("/stream", ensureRole("admin", "operator"), (req, res) => {
  proxySsePost("/ferry/stream", req, res);
});

router.post("/chat", ensureRole("admin", "operator"), (req, res) => {
  proxySsePost("/ferry/chat", req, res);
});

router.get("/swarm", (req, res) => {
  proxySseGet("/ferry/swarm", req, res);
});

router.get("/approvals/stream", (req, res) => {
  proxySseGet("/ferry/approvals/stream", req, res);
});

router.get("/notifications", (req, res) => {
  proxySseGet("/ferry/notifications", req, res);
});

router.get("/situational", (req, res) => {
  proxySseGet("/ferry/situational", req, res);
});

export default router;
