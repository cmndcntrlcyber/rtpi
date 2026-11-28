import { describe, it, expect } from "vitest";
import { docmostAiLogs, docmostAiActionEnum, aiProviderEnum } from "@shared/schema";
import { getTableName, getTableColumns } from "drizzle-orm";

describe("docmostAiLogs schema", () => {
  it("exports the table from @shared/schema", () => {
    expect(docmostAiLogs).toBeDefined();
  });

  it("has the correct table name", () => {
    expect(getTableName(docmostAiLogs)).toBe("docmost_ai_logs");
  });

  it("has all required columns", () => {
    const cols = getTableColumns(docmostAiLogs);
    const columnNames = Object.keys(cols);

    expect(columnNames).toContain("id");
    expect(columnNames).toContain("userId");
    expect(columnNames).toContain("pageId");
    expect(columnNames).toContain("action");
    expect(columnNames).toContain("provider");
    expect(columnNames).toContain("modelUsed");
    expect(columnNames).toContain("prompt");
    expect(columnNames).toContain("response");
    expect(columnNames).toContain("tokensUsed");
    expect(columnNames).toContain("durationMs");
    expect(columnNames).toContain("success");
    expect(columnNames).toContain("errorMessage");
    expect(columnNames).toContain("createdAt");
  });
});

describe("docmostAiActionEnum", () => {
  it("exports the enum from @shared/schema", () => {
    expect(docmostAiActionEnum).toBeDefined();
  });

  it("contains all six AI actions", () => {
    expect(docmostAiActionEnum.enumValues).toEqual(
      expect.arrayContaining(["summarize", "rewrite", "complete", "translate", "explain", "qa"]),
    );
    expect(docmostAiActionEnum.enumValues).toHaveLength(6);
  });
});

describe("aiProviderEnum includes vllm", () => {
  it("contains vllm alongside existing providers", () => {
    expect(aiProviderEnum.enumValues).toContain("vllm");
    expect(aiProviderEnum.enumValues).toContain("ollama");
    expect(aiProviderEnum.enumValues).toContain("openai");
    expect(aiProviderEnum.enumValues).toContain("anthropic");
  });
});
