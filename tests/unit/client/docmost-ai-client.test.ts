import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const originalFetch = globalThis.fetch;

function mockFetchOk(body: unknown) {
  globalThis.fetch = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: () => Promise.resolve(body),
  });
}

function mockFetchError(status: number, body: unknown) {
  globalThis.fetch = vi.fn().mockResolvedValue({
    ok: false,
    status,
    json: () => Promise.resolve(body),
  });
}

describe("DocMost AI API client", () => {
  let client: typeof import("../../../client/docmost-ai/api-client");

  beforeEach(async () => {
    vi.resetModules();
    client = await import("../../../client/docmost-ai/api-client");
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe("summarize", () => {
    it("sends correct POST body", async () => {
      mockFetchOk({ result: "Summary.", provider: "ollama", model: "qwen3:8b", durationMs: 100 });

      const result = await client.summarize("Long text here");

      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/api/v1/docmost-ai/summarize",
        expect.objectContaining({
          method: "POST",
          credentials: "same-origin",
          headers: expect.objectContaining({ "Content-Type": "application/json" }),
          body: JSON.stringify({ content: "Long text here" }),
        }),
      );
      expect(result.result).toBe("Summary.");
    });

    it("passes optional maxLength", async () => {
      mockFetchOk({ result: "Short.", provider: "ollama", model: "qwen3:8b", durationMs: 50 });

      await client.summarize("text", { maxLength: 50 });

      const callBody = JSON.parse((globalThis.fetch as any).mock.calls[0][1].body);
      expect(callBody.maxLength).toBe(50);
    });
  });

  describe("rewrite", () => {
    it("sends content with tone and style options", async () => {
      mockFetchOk({ result: "Formal text.", provider: "ollama", model: "qwen3:8b", durationMs: 100 });

      await client.rewrite("rough draft", { tone: "formal", style: "concise" });

      const callBody = JSON.parse((globalThis.fetch as any).mock.calls[0][1].body);
      expect(callBody.content).toBe("rough draft");
      expect(callBody.tone).toBe("formal");
      expect(callBody.style).toBe("concise");
    });
  });

  describe("complete", () => {
    it("sends content for completion", async () => {
      mockFetchOk({ result: "continued...", provider: "ollama", model: "qwen3:8b", durationMs: 100 });

      const result = await client.complete("The quick brown");
      expect(result.result).toBe("continued...");

      const callBody = JSON.parse((globalThis.fetch as any).mock.calls[0][1].body);
      expect(callBody.content).toBe("The quick brown");
    });
  });

  describe("translate", () => {
    it("sends content and targetLanguage", async () => {
      mockFetchOk({ result: "Hola", provider: "ollama", model: "qwen3:8b", durationMs: 100 });

      await client.translate("Hello", "Spanish");

      const callBody = JSON.parse((globalThis.fetch as any).mock.calls[0][1].body);
      expect(callBody.content).toBe("Hello");
      expect(callBody.targetLanguage).toBe("Spanish");
    });
  });

  describe("explain", () => {
    it("sends content with optional audience", async () => {
      mockFetchOk({ result: "Explanation.", provider: "ollama", model: "qwen3:8b", durationMs: 100 });

      await client.explain("TCP handshake", { audience: "non-technical" });

      const callBody = JSON.parse((globalThis.fetch as any).mock.calls[0][1].body);
      expect(callBody.content).toBe("TCP handshake");
      expect(callBody.audience).toBe("non-technical");
    });
  });

  describe("qa", () => {
    it("sends question and context", async () => {
      mockFetchOk({ result: "42", provider: "ollama", model: "qwen3:8b", durationMs: 100 });

      await client.qa("What is the answer?", "The answer is 42.");

      const callBody = JSON.parse((globalThis.fetch as any).mock.calls[0][1].body);
      expect(callBody.question).toBe("What is the answer?");
      expect(callBody.context).toBe("The answer is 42.");
    });
  });

  describe("error handling", () => {
    it("throws on 400 with error message", async () => {
      mockFetchError(400, { error: "content is required" });

      await expect(client.summarize("")).rejects.toThrow("content is required");
    });

    it("throws on 502 with provider error", async () => {
      mockFetchError(502, { error: "No inference provider available" });

      await expect(client.summarize("text")).rejects.toThrow(/inference provider/i);
    });
  });
});
