/**
 * Harness API — v3.11 WS3
 *
 * Express routes for direct nexus-harness interaction via MCP HTTP
 * and read-only intelligence store queries. Exposes sessions, tools,
 * skills, models, and all 6 intelligence feedback loop metrics.
 */

import { Router } from "express";
import { ensureAuthenticated, ensureRole } from "../../auth/middleware";
import { harnessMcpClient } from "../../services/harness-mcp-client";
import { intelQueryClient } from "../../services/intel-query-client";
import { createLogger } from "../../lib/logger";

const log = createLogger("harness-api");
const router = Router();
router.use(ensureAuthenticated);

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

router.get("/health", async (_req, res) => {
  const results: Record<string, unknown> = {};
  try {
    results.mcp = await harnessMcpClient.checkHealth();
  } catch (e) {
    results.mcp = { status: "unreachable", error: (e as Error).message };
  }
  try {
    results.intel_db = await intelQueryClient.checkConnection();
  } catch {
    results.intel_db = false;
  }
  res.json(results);
});

// ---------------------------------------------------------------------------
// MCP — sessions
// ---------------------------------------------------------------------------

router.get("/sessions", async (req, res) => {
  try {
    const engagement = req.query.engagement as string | undefined;
    res.json(await harnessMcpClient.listSessions(engagement));
  } catch (e) {
    res.status(502).json({ error: (e as Error).message, sessions: [] });
  }
});

router.get("/sessions/:id", async (req, res) => {
  try {
    const info = await harnessMcpClient.getSessionInfo(req.params.id);
    if (!info) return res.status(404).json({ error: "Session not found" });
    res.json(info);
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

// ---------------------------------------------------------------------------
// MCP — task execution
// ---------------------------------------------------------------------------

router.post("/task", ensureRole("admin", "operator"), async (req, res) => {
  const { task, mode } = req.body;
  if (!task || typeof task !== "string") {
    return res.status(400).json({ error: "task (string) is required" });
  }
  try {
    const result = await harnessMcpClient.runTask(task, mode);
    res.json({ result });
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

// ---------------------------------------------------------------------------
// MCP — tools and skills
// ---------------------------------------------------------------------------

router.get("/tools", async (_req, res) => {
  try {
    res.json(await harnessMcpClient.listTools());
  } catch (e) {
    res.status(502).json({ error: (e as Error).message, tools: [] });
  }
});

router.get("/skills", async (_req, res) => {
  try {
    res.json(await harnessMcpClient.listSkills());
  } catch (e) {
    res.status(502).json({ error: (e as Error).message, skills: [] });
  }
});

router.get("/skills/:name", async (req, res) => {
  try {
    const body = await harnessMcpClient.readSkill(req.params.name);
    res.type("text/markdown").send(body);
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

router.get("/models", async (_req, res) => {
  try {
    res.json(await harnessMcpClient.getModels());
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

// ---------------------------------------------------------------------------
// Intelligence — tool effectiveness (loop 8a)
// ---------------------------------------------------------------------------

router.get("/intel/tools", async (req, res) => {
  try {
    const taskType = req.query.task_type as string | undefined;
    res.json(await intelQueryClient.getToolEffectiveness(taskType));
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

// ---------------------------------------------------------------------------
// Intelligence — technique correlation (loop 8b)
// ---------------------------------------------------------------------------

router.get("/intel/techniques", async (req, res) => {
  try {
    const engagementId = req.query.engagement_id as string | undefined;
    res.json(await intelQueryClient.getTechniqueCorrelation(engagementId));
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

// ---------------------------------------------------------------------------
// Intelligence — MCP reliability (loop 8e)
// ---------------------------------------------------------------------------

router.get("/intel/mcp-health", async (_req, res) => {
  try {
    res.json(await intelQueryClient.getMcpReliability());
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

// ---------------------------------------------------------------------------
// Intelligence — systemic insights (loop 8f)
// ---------------------------------------------------------------------------

router.get("/intel/insights", async (req, res) => {
  try {
    const activeOnly = req.query.active !== "false";
    res.json(await intelQueryClient.getSystemicInsights(activeOnly));
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

// ---------------------------------------------------------------------------
// Intelligence — session metrics
// ---------------------------------------------------------------------------

router.get("/intel/metrics", async (req, res) => {
  try {
    const sessionId = req.query.session_id as string | undefined;
    res.json(await intelQueryClient.getSessionMetrics(sessionId));
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

// ---------------------------------------------------------------------------
// Intelligence — engagement state
// ---------------------------------------------------------------------------

router.get("/intel/engagements", async (req, res) => {
  try {
    const id = req.query.id as string | undefined;
    res.json(await intelQueryClient.getEngagementState(id));
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

// ---------------------------------------------------------------------------
// Intelligence — swarm history
// ---------------------------------------------------------------------------

router.get("/intel/swarm", async (req, res) => {
  try {
    const limit = parseInt(req.query.limit as string, 10) || 20;
    res.json(await intelQueryClient.getSwarmHistory(Math.min(limit, 100)));
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

// ---------------------------------------------------------------------------
// Intelligence — anti-pattern violations
// ---------------------------------------------------------------------------

router.get("/intel/anti-patterns", async (_req, res) => {
  try {
    res.json(await intelQueryClient.getAntiPatternViolations());
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

export default router;
