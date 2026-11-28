import { Router, type Request, type Response } from "express";
import { ensureAuthenticated } from "../../auth/middleware";
import { readFeatureFlags } from "@shared/feature-flags";
import {
  routeReasoning,
  NoInferenceProviderAvailable,
  type RouteReasoningRequest,
} from "../../services/inference/inference-router";
import { db } from "../../db";
import { docmostAiLogs } from "@shared/schema";
import { createLogger } from "../../lib/logger";

const log = createLogger("docmost-ai");
const router = Router();
router.use(ensureAuthenticated);

function docmostAiEnabled(): boolean {
  return readFeatureFlags(process.env).docmostAi;
}

type AiAction = "summarize" | "rewrite" | "complete" | "translate" | "explain" | "qa";

interface AiRequestBase {
  userId: string;
  pageId?: string;
  action: AiAction;
}

async function runAi(
  base: AiRequestBase,
  req: RouteReasoningRequest,
  res: Response,
): Promise<void> {
  const start = Date.now();
  try {
    const result = await routeReasoning(req);
    const durationMs = Date.now() - start;

    db.insert(docmostAiLogs)
      .values({
        userId: base.userId,
        pageId: base.pageId ?? null,
        action: base.action,
        provider: result.provider as any,
        modelUsed: result.model,
        prompt: req.messages.map((m) => m.content).join("\n"),
        response: result.response.text,
        tokensUsed: null,
        durationMs,
        success: true,
        errorMessage: null,
      })
      .returning()
      .catch((err: unknown) => log.error("Failed to log docmost-ai success", err));

    res.json({
      result: result.response.text,
      provider: result.provider,
      model: result.model,
      durationMs,
    });
  } catch (err: unknown) {
    const durationMs = Date.now() - start;
    const errorMessage = err instanceof Error ? err.message : "Unknown error";

    db.insert(docmostAiLogs)
      .values({
        userId: base.userId,
        pageId: base.pageId ?? null,
        action: base.action,
        provider: "ollama",
        modelUsed: "unknown",
        prompt: req.messages.map((m) => m.content).join("\n"),
        response: null,
        tokensUsed: null,
        durationMs,
        success: false,
        errorMessage,
      })
      .returning()
      .catch((logErr: unknown) => log.error("Failed to log docmost-ai failure", logErr));

    if (err instanceof NoInferenceProviderAvailable) {
      res.status(502).json({ error: "No inference provider available", attempts: err.attempts });
      return;
    }
    log.error("docmost-ai unexpected error", err);
    res.status(500).json({ error: errorMessage });
  }
}

// ---------------------------------------------------------------------------
// POST /summarize
// ---------------------------------------------------------------------------

router.post("/summarize", async (req: Request, res: Response) => {
  if (!docmostAiEnabled()) {
    res.status(400).json({ error: "FF_DOCMOST_AI is not enabled" });
    return;
  }
  const { content, maxLength, pageId } = req.body;
  if (!content || typeof content !== "string") {
    res.status(400).json({ error: "content is required" });
    return;
  }
  const lengthHint = maxLength ? ` Keep the summary under ${maxLength} words.` : "";
  await runAi(
    { userId: (req as any).user.id, pageId, action: "summarize" },
    {
      system: `Summarize the following document content concisely.${lengthHint} Return only the summary, no preamble.`,
      messages: [{ role: "user", content }],
    },
    res,
  );
});

// ---------------------------------------------------------------------------
// POST /rewrite
// ---------------------------------------------------------------------------

router.post("/rewrite", async (req: Request, res: Response) => {
  if (!docmostAiEnabled()) {
    res.status(400).json({ error: "FF_DOCMOST_AI is not enabled" });
    return;
  }
  const { content, tone, style, pageId } = req.body;
  if (!content || typeof content !== "string") {
    res.status(400).json({ error: "content is required" });
    return;
  }
  const modifiers: string[] = [];
  if (tone) modifiers.push(`Use a ${tone} tone.`);
  if (style) modifiers.push(`Write in a ${style} style.`);
  const extra = modifiers.length > 0 ? " " + modifiers.join(" ") : "";
  await runAi(
    { userId: (req as any).user.id, pageId, action: "rewrite" },
    {
      system: `Rewrite the following text while preserving the original meaning.${extra} Return only the rewritten text.`,
      messages: [{ role: "user", content }],
    },
    res,
  );
});

// ---------------------------------------------------------------------------
// POST /complete
// ---------------------------------------------------------------------------

router.post("/complete", async (req: Request, res: Response) => {
  if (!docmostAiEnabled()) {
    res.status(400).json({ error: "FF_DOCMOST_AI is not enabled" });
    return;
  }
  const { content, context, pageId } = req.body;
  if (!content || typeof content !== "string") {
    res.status(400).json({ error: "content is required" });
    return;
  }
  const contextHint = context ? `\n\nAdditional context: ${context}` : "";
  await runAi(
    { userId: (req as any).user.id, pageId, action: "complete" },
    {
      system: `Continue writing from where this text leaves off. Match the existing tone and style. Return only the continuation, do not repeat the input.${contextHint}`,
      messages: [{ role: "user", content }],
    },
    res,
  );
});

// ---------------------------------------------------------------------------
// POST /translate
// ---------------------------------------------------------------------------

router.post("/translate", async (req: Request, res: Response) => {
  if (!docmostAiEnabled()) {
    res.status(400).json({ error: "FF_DOCMOST_AI is not enabled" });
    return;
  }
  const { content, targetLanguage, pageId } = req.body;
  if (!content || typeof content !== "string") {
    res.status(400).json({ error: "content is required" });
    return;
  }
  if (!targetLanguage || typeof targetLanguage !== "string") {
    res.status(400).json({ error: "targetLanguage is required" });
    return;
  }
  await runAi(
    { userId: (req as any).user.id, pageId, action: "translate" },
    {
      system: `Translate the following text to ${targetLanguage}. Preserve formatting and structure. Return only the translated text.`,
      messages: [{ role: "user", content }],
    },
    res,
  );
});

// ---------------------------------------------------------------------------
// POST /explain
// ---------------------------------------------------------------------------

router.post("/explain", async (req: Request, res: Response) => {
  if (!docmostAiEnabled()) {
    res.status(400).json({ error: "FF_DOCMOST_AI is not enabled" });
    return;
  }
  const { content, audience, pageId } = req.body;
  if (!content || typeof content !== "string") {
    res.status(400).json({ error: "content is required" });
    return;
  }
  const audienceHint = audience ? ` Tailor the explanation for a ${audience} audience.` : "";
  await runAi(
    { userId: (req as any).user.id, pageId, action: "explain" },
    {
      system: `Explain the following content clearly and thoroughly.${audienceHint} Return only the explanation.`,
      messages: [{ role: "user", content }],
    },
    res,
  );
});

// ---------------------------------------------------------------------------
// POST /qa
// ---------------------------------------------------------------------------

router.post("/qa", async (req: Request, res: Response) => {
  if (!docmostAiEnabled()) {
    res.status(400).json({ error: "FF_DOCMOST_AI is not enabled" });
    return;
  }
  const { question, context, pageId } = req.body;
  if (!question || typeof question !== "string") {
    res.status(400).json({ error: "question is required" });
    return;
  }
  if (!context || typeof context !== "string") {
    res.status(400).json({ error: "context is required" });
    return;
  }
  await runAi(
    { userId: (req as any).user.id, pageId, action: "qa" },
    {
      system: `Answer the question using only the provided context. If the answer is not in the context, say so. Do not make up information.\n\nContext:\n${context}`,
      messages: [{ role: "user", content: question }],
    },
    res,
  );
});

export default router;
