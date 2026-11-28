import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import express from "express";

vi.mock("../../../../server/lib/logger", () => ({
  createLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

const mockRouteReasoning = vi.fn();
vi.mock("../../../../server/services/inference/inference-router", () => ({
  routeReasoning: (...args: unknown[]) => mockRouteReasoning(...args),
  NoInferenceProviderAvailable: class extends Error {
    kind = "reasoning";
    attempts = [{ provider: "ollama", model: "test", source: "default", outcome: "error", error: "down" }];
    constructor() {
      super("No inference provider available");
      this.name = "NoInferenceProviderAvailable";
    }
  },
}));

const mockInsertValues = vi.fn().mockReturnValue({ returning: vi.fn().mockResolvedValue([{ id: "log-1" }]) });
const mockInsert = vi.fn().mockReturnValue({ values: mockInsertValues });
vi.mock("../../../../server/db", () => ({
  db: { insert: (...args: unknown[]) => mockInsert(...args) },
}));

vi.mock("../../../../server/auth/middleware", () => ({
  ensureAuthenticated: (req: any, res: any, next: any) => {
    if (req.user) {
      next();
    } else {
      res.status(401).json({ error: "Unauthorized" });
    }
  },
  ensureRole:
    (...roles: string[]) =>
    (req: any, res: any, next: any) => {
      const user = req.user as any;
      if (user && roles.includes(user.role)) {
        next();
      } else {
        res.status(403).json({ error: "Forbidden" });
      }
    },
}));

function makeSuccessResponse(text: string) {
  return {
    ok: true,
    provider: "ollama",
    model: "qwen3:8b",
    source: "default",
    response: { text, raw: {} },
    attempts: [{ provider: "ollama", model: "qwen3:8b", source: "default", outcome: "success", durationMs: 150 }],
  };
}

describe("DocMost AI API", () => {
  let app: express.Application;
  let appNoAuth: express.Application;

  beforeAll(async () => {
    app = express();
    app.use(express.json());
    app.use((req: any, _res, next) => {
      req.user = { id: "user-1", role: "operator" };
      next();
    });

    appNoAuth = express();
    appNoAuth.use(express.json());

    const { default: router } = await import("../../../../server/api/v1/docmost-ai");
    app.use("/api/v1/docmost-ai", router);
    appNoAuth.use("/api/v1/docmost-ai", router);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FF_DOCMOST_AI = "true";
  });

  // -------------------------------------------------------------------------
  // Feature flag guard
  // -------------------------------------------------------------------------

  describe("feature flag guard", () => {
    it("returns 400 when FF_DOCMOST_AI is disabled", async () => {
      process.env.FF_DOCMOST_AI = "false";
      const res = await request(app).post("/api/v1/docmost-ai/summarize").send({ content: "hello" });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/FF_DOCMOST_AI/);
    });
  });

  // -------------------------------------------------------------------------
  // Auth guard
  // -------------------------------------------------------------------------

  describe("authentication", () => {
    it("returns 401 when not authenticated", async () => {
      const res = await request(appNoAuth).post("/api/v1/docmost-ai/summarize").send({ content: "hello" });
      expect(res.status).toBe(401);
    });
  });

  // -------------------------------------------------------------------------
  // POST /summarize
  // -------------------------------------------------------------------------

  describe("POST /summarize", () => {
    it("returns 400 when content is missing", async () => {
      const res = await request(app).post("/api/v1/docmost-ai/summarize").send({});
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/content/i);
    });

    it("calls routeReasoning and returns result", async () => {
      mockRouteReasoning.mockResolvedValue(makeSuccessResponse("A concise summary."));

      const res = await request(app).post("/api/v1/docmost-ai/summarize").send({ content: "Long document text..." });

      expect(res.status).toBe(200);
      expect(res.body.result).toBe("A concise summary.");
      expect(res.body.provider).toBe("ollama");
      expect(res.body.model).toBe("qwen3:8b");
      expect(typeof res.body.durationMs).toBe("number");

      expect(mockRouteReasoning).toHaveBeenCalledOnce();
      const callArg = mockRouteReasoning.mock.calls[0][0];
      expect(callArg.messages[0].content).toContain("Long document text...");
      expect(callArg.system).toMatch(/summar/i);
    });

    it("logs success to docmostAiLogs", async () => {
      mockRouteReasoning.mockResolvedValue(makeSuccessResponse("Summary."));
      await request(app).post("/api/v1/docmost-ai/summarize").send({ content: "text" });
      expect(mockInsert).toHaveBeenCalled();
      expect(mockInsertValues).toHaveBeenCalled();
      const logEntry = mockInsertValues.mock.calls[0][0];
      expect(logEntry.action).toBe("summarize");
      expect(logEntry.success).toBe(true);
      expect(logEntry.userId).toBe("user-1");
    });

    it("returns 502 when all providers fail", async () => {
      const { NoInferenceProviderAvailable } = await import(
        "../../../../server/services/inference/inference-router"
      );
      mockRouteReasoning.mockRejectedValue(new NoInferenceProviderAvailable());

      const res = await request(app).post("/api/v1/docmost-ai/summarize").send({ content: "text" });
      expect(res.status).toBe(502);
      expect(res.body.error).toMatch(/inference/i);
    });

    it("logs failure with success=false", async () => {
      const { NoInferenceProviderAvailable } = await import(
        "../../../../server/services/inference/inference-router"
      );
      mockRouteReasoning.mockRejectedValue(new NoInferenceProviderAvailable());

      await request(app).post("/api/v1/docmost-ai/summarize").send({ content: "text" });
      expect(mockInsertValues).toHaveBeenCalled();
      const logEntry = mockInsertValues.mock.calls[0][0];
      expect(logEntry.success).toBe(false);
      expect(logEntry.errorMessage).toBeTruthy();
    });

    it("respects optional maxLength parameter in system prompt", async () => {
      mockRouteReasoning.mockResolvedValue(makeSuccessResponse("Short."));
      await request(app).post("/api/v1/docmost-ai/summarize").send({ content: "text", maxLength: 50 });
      const callArg = mockRouteReasoning.mock.calls[0][0];
      expect(callArg.system).toMatch(/50/);
    });
  });

  // -------------------------------------------------------------------------
  // POST /rewrite
  // -------------------------------------------------------------------------

  describe("POST /rewrite", () => {
    it("returns 400 when content is missing", async () => {
      const res = await request(app).post("/api/v1/docmost-ai/rewrite").send({});
      expect(res.status).toBe(400);
    });

    it("calls routeReasoning with tone/style modifiers", async () => {
      mockRouteReasoning.mockResolvedValue(makeSuccessResponse("Rewritten text."));
      const res = await request(app)
        .post("/api/v1/docmost-ai/rewrite")
        .send({ content: "rough draft", tone: "formal", style: "concise" });

      expect(res.status).toBe(200);
      expect(res.body.result).toBe("Rewritten text.");
      const callArg = mockRouteReasoning.mock.calls[0][0];
      expect(callArg.system).toMatch(/formal/i);
      expect(callArg.system).toMatch(/concise/i);
    });
  });

  // -------------------------------------------------------------------------
  // POST /complete
  // -------------------------------------------------------------------------

  describe("POST /complete", () => {
    it("returns 400 when content is missing", async () => {
      const res = await request(app).post("/api/v1/docmost-ai/complete").send({});
      expect(res.status).toBe(400);
    });

    it("calls routeReasoning to continue writing", async () => {
      mockRouteReasoning.mockResolvedValue(makeSuccessResponse("...continued text."));
      const res = await request(app)
        .post("/api/v1/docmost-ai/complete")
        .send({ content: "The quick brown fox" });

      expect(res.status).toBe(200);
      expect(res.body.result).toBe("...continued text.");
      const callArg = mockRouteReasoning.mock.calls[0][0];
      expect(callArg.system).toMatch(/continu/i);
    });
  });

  // -------------------------------------------------------------------------
  // POST /translate
  // -------------------------------------------------------------------------

  describe("POST /translate", () => {
    it("returns 400 when content is missing", async () => {
      const res = await request(app).post("/api/v1/docmost-ai/translate").send({ targetLanguage: "Spanish" });
      expect(res.status).toBe(400);
    });

    it("returns 400 when targetLanguage is missing", async () => {
      const res = await request(app).post("/api/v1/docmost-ai/translate").send({ content: "hello" });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/targetLanguage/i);
    });

    it("calls routeReasoning with target language", async () => {
      mockRouteReasoning.mockResolvedValue(makeSuccessResponse("Hola mundo."));
      const res = await request(app)
        .post("/api/v1/docmost-ai/translate")
        .send({ content: "Hello world.", targetLanguage: "Spanish" });

      expect(res.status).toBe(200);
      expect(res.body.result).toBe("Hola mundo.");
      const callArg = mockRouteReasoning.mock.calls[0][0];
      expect(callArg.system).toMatch(/Spanish/);
    });
  });

  // -------------------------------------------------------------------------
  // POST /explain
  // -------------------------------------------------------------------------

  describe("POST /explain", () => {
    it("returns 400 when content is missing", async () => {
      const res = await request(app).post("/api/v1/docmost-ai/explain").send({});
      expect(res.status).toBe(400);
    });

    it("calls routeReasoning with audience modifier", async () => {
      mockRouteReasoning.mockResolvedValue(makeSuccessResponse("Simple explanation."));
      const res = await request(app)
        .post("/api/v1/docmost-ai/explain")
        .send({ content: "TCP handshake", audience: "non-technical" });

      expect(res.status).toBe(200);
      const callArg = mockRouteReasoning.mock.calls[0][0];
      expect(callArg.system).toMatch(/non-technical/i);
    });
  });

  // -------------------------------------------------------------------------
  // POST /qa
  // -------------------------------------------------------------------------

  describe("POST /qa", () => {
    it("returns 400 when question is missing", async () => {
      const res = await request(app).post("/api/v1/docmost-ai/qa").send({ context: "some context" });
      expect(res.status).toBe(400);
    });

    it("returns 400 when context is missing", async () => {
      const res = await request(app).post("/api/v1/docmost-ai/qa").send({ question: "what?" });
      expect(res.status).toBe(400);
    });

    it("calls routeReasoning with question and context", async () => {
      mockRouteReasoning.mockResolvedValue(makeSuccessResponse("The answer is 42."));
      const res = await request(app)
        .post("/api/v1/docmost-ai/qa")
        .send({ question: "What is the answer?", context: "The answer to everything is 42." });

      expect(res.status).toBe(200);
      expect(res.body.result).toBe("The answer is 42.");
      const callArg = mockRouteReasoning.mock.calls[0][0];
      expect(callArg.system).toMatch(/context/i);
      expect(callArg.messages[0].content).toContain("What is the answer?");
    });
  });
});
