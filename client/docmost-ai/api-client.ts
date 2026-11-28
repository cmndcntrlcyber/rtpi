interface AiResponse {
  result: string;
  provider: string;
  model: string;
  durationMs: number;
}

class DocmostAiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "DocmostAiError";
    this.status = status;
  }
}

async function post(endpoint: string, body: Record<string, unknown>): Promise<AiResponse> {
  const res = await fetch(`/api/v1/docmost-ai/${endpoint}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new DocmostAiError(res.status, data.error || `Request failed with status ${res.status}`);
  }
  return data as AiResponse;
}

export function summarize(content: string, opts?: { maxLength?: number; pageId?: string }): Promise<AiResponse> {
  return post("summarize", { content, ...opts });
}

export function rewrite(
  content: string,
  opts?: { tone?: string; style?: string; pageId?: string },
): Promise<AiResponse> {
  return post("rewrite", { content, ...opts });
}

export function complete(content: string, opts?: { context?: string; pageId?: string }): Promise<AiResponse> {
  return post("complete", { content, ...opts });
}

export function translate(content: string, targetLanguage: string, opts?: { pageId?: string }): Promise<AiResponse> {
  return post("translate", { content, targetLanguage, ...opts });
}

export function explain(content: string, opts?: { audience?: string; pageId?: string }): Promise<AiResponse> {
  return post("explain", { content, ...opts });
}

export function qa(question: string, context: string, opts?: { pageId?: string }): Promise<AiResponse> {
  return post("qa", { question, context, ...opts });
}
