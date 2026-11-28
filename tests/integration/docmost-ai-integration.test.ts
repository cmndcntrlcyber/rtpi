import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import express from "express";

vi.mock("../../server/lib/logger", () => ({
  createLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

const mockRouteReasoning = vi.fn();
vi.mock("../../server/services/inference/inference-router", () => ({
  routeReasoning: (...args: unknown[]) => mockRouteReasoning(...args),
  NoInferenceProviderAvailable: class extends Error {
    kind = "reasoning";
    attempts = [];
    constructor() {
      super("No inference provider available");
      this.name = "NoInferenceProviderAvailable";
    }
  },
}));

const insertLogs: Record<string, unknown>[] = [];
vi.mock("../../server/db", () => ({
  db: {
    insert: vi.fn(() => ({
      values: vi.fn((val: Record<string, unknown>) => {
        insertLogs.push(val);
        return { returning: vi.fn().mockResolvedValue([{ id: "log-1" }]) };
      }),
    })),
  },
}));

vi.mock("../../server/auth/middleware", () => ({
  ensureAuthenticated: (req: any, res: any, next: any) => {
    if (req.user) next();
    else res.status(401).json({ error: "Unauthorized" });
  },
  ensureRole:
    (...roles: string[]) =>
    (req: any, res: any, next: any) => {
      if (req.user && roles.includes(req.user.role)) next();
      else res.status(403).json({ error: "Forbidden" });
    },
}));

function successResponse(text: string) {
  return {
    ok: true,
    provider: "anthropic",
    model: "claude-sonnet-4-5-20250514",
    source: "default",
    response: { text, raw: {} },
    attempts: [
      {
        provider: "anthropic",
        model: "claude-sonnet-4-5-20250514",
        source: "default",
        outcome: "success",
        durationMs: 200,
      },
    ],
  };
}

describe("DocMost AI Integration", () => {
  let app: express.Application;

  beforeAll(async () => {
    app = express();
    app.use(express.json());
    app.use((req: any, _res, next) => {
      req.user = { id: "integ-user", role: "operator" };
      next();
    });
    const { default: router } = await import("../../server/api/v1/docmost-ai");
    app.use("/api/v1/docmost-ai", router);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    insertLogs.length = 0;
    process.env.FF_DOCMOST_AI = "true";
  });

  it("full lifecycle: summarize request → response → audit log", async () => {
    mockRouteReasoning.mockResolvedValue(successResponse("Executive summary here."));

    const res = await request(app)
      .post("/api/v1/docmost-ai/summarize")
      .send({ content: "A very long document about penetration testing..." });

    expect(res.status).toBe(200);
    expect(res.body.result).toBe("Executive summary here.");
    expect(res.body.provider).toBe("anthropic");
    expect(res.body.model).toBe("claude-sonnet-4-5-20250514");
    expect(typeof res.body.durationMs).toBe("number");

    expect(insertLogs).toHaveLength(1);
    expect(insertLogs[0]).toMatchObject({
      userId: "integ-user",
      action: "summarize",
      success: true,
    });
  });

  it("feature flag toggle: disabled → 400, enabled → processes", async () => {
    process.env.FF_DOCMOST_AI = "false";
    const off = await request(app).post("/api/v1/docmost-ai/rewrite").send({ content: "text" });
    expect(off.status).toBe(400);

    process.env.FF_DOCMOST_AI = "true";
    mockRouteReasoning.mockResolvedValue(successResponse("Rewritten."));
    const on = await request(app).post("/api/v1/docmost-ai/rewrite").send({ content: "text" });
    expect(on.status).toBe(200);
  });

  it("all six actions produce correct system prompts", async () => {
    const cases = [
      { endpoint: "/summarize", body: { content: "text" }, match: /summar/i },
      { endpoint: "/rewrite", body: { content: "text", tone: "casual" }, match: /casual/i },
      { endpoint: "/complete", body: { content: "text" }, match: /continu/i },
      { endpoint: "/translate", body: { content: "text", targetLanguage: "French" }, match: /French/ },
      { endpoint: "/explain", body: { content: "text", audience: "beginner" }, match: /beginner/i },
      { endpoint: "/qa", body: { question: "why?", context: "because" }, match: /context/i },
    ];

    for (const { endpoint, body, match } of cases) {
      mockRouteReasoning.mockResolvedValue(successResponse("ok"));
      await request(app).post(`/api/v1/docmost-ai${endpoint}`).send(body);
      const callArg = mockRouteReasoning.mock.calls.at(-1)?.[0];
      expect(callArg.system, `system prompt for ${endpoint}`).toMatch(match);
    }
  });

  it("inference failure logs with success=false", async () => {
    const { NoInferenceProviderAvailable } = await import(
      "../../server/services/inference/inference-router"
    );
    mockRouteReasoning.mockRejectedValue(new NoInferenceProviderAvailable());

    const res = await request(app).post("/api/v1/docmost-ai/explain").send({ content: "text" });
    expect(res.status).toBe(502);
    expect(insertLogs).toHaveLength(1);
    expect(insertLogs[0]).toMatchObject({
      action: "explain",
      success: false,
    });
    expect(insertLogs[0].errorMessage).toBeTruthy();
  });
});
