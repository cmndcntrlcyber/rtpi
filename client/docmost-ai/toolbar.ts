import * as api from "./api-client";

export interface AiAction {
  id: string;
  label: string;
  needsSelection: boolean;
}

export const ACTIONS: AiAction[] = [
  { id: "summarize", label: "Summarize", needsSelection: true },
  { id: "rewrite", label: "Rewrite", needsSelection: true },
  { id: "complete", label: "Complete", needsSelection: true },
  { id: "translate", label: "Translate", needsSelection: true },
  { id: "explain", label: "Explain", needsSelection: true },
  { id: "qa", label: "Q&A", needsSelection: true },
];

export function findEditor(doc: Document): HTMLElement | null {
  return doc.querySelector<HTMLElement>(".ProseMirror");
}

export function createToolbarElement(doc: Document): HTMLDivElement {
  const toolbar = doc.createElement("div");
  toolbar.id = "docmost-ai-toolbar";
  toolbar.style.display = "none";
  toolbar.style.position = "absolute";
  toolbar.style.zIndex = "9999";
  toolbar.style.background = "#1a1a2e";
  toolbar.style.border = "1px solid #333";
  toolbar.style.borderRadius = "8px";
  toolbar.style.padding = "4px";
  toolbar.style.boxShadow = "0 4px 12px rgba(0,0,0,0.3)";
  toolbar.style.display = "none";

  for (const action of ACTIONS) {
    const btn = doc.createElement("button");
    btn.textContent = action.label;
    btn.dataset.action = action.id;
    btn.style.padding = "6px 12px";
    btn.style.margin = "2px";
    btn.style.border = "none";
    btn.style.borderRadius = "4px";
    btn.style.cursor = "pointer";
    btn.style.fontSize = "13px";
    btn.style.background = "#2d2d44";
    btn.style.color = "#e0e0e0";
    toolbar.appendChild(btn);
  }

  return toolbar;
}

function getSelectedText(win: Window): string {
  const selection = win.getSelection();
  return selection ? selection.toString().trim() : "";
}

async function handleAction(actionId: string, selectedText: string, editor: HTMLElement): Promise<void> {
  const statusEl = editor.ownerDocument.getElementById("docmost-ai-status");

  function setStatus(msg: string) {
    if (statusEl) statusEl.textContent = msg;
  }

  setStatus(`Running ${actionId}...`);

  try {
    let result: { result: string };
    switch (actionId) {
      case "summarize":
        result = await api.summarize(selectedText);
        break;
      case "rewrite":
        result = await api.rewrite(selectedText);
        break;
      case "complete":
        result = await api.complete(selectedText);
        break;
      case "translate":
        result = await api.translate(selectedText, "English");
        break;
      case "explain":
        result = await api.explain(selectedText);
        break;
      case "qa":
        result = await api.qa(selectedText, editor.textContent || "");
        break;
      default:
        setStatus("Unknown action");
        return;
    }

    const selection = editor.ownerDocument.defaultView?.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      range.deleteContents();
      range.insertNode(editor.ownerDocument.createTextNode(result.result));
      selection.collapseToEnd();
    }
    setStatus("");
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "AI request failed";
    setStatus(`Error: ${msg}`);
    setTimeout(() => setStatus(""), 5000);
  }
}

export function initToolbar(doc: Document): void {
  const editor = findEditor(doc);
  if (!editor) {
    const observer = new MutationObserver((_mutations, obs) => {
      if (findEditor(doc)) {
        obs.disconnect();
        initToolbar(doc);
      }
    });
    observer.observe(doc.body, { childList: true, subtree: true });
    return;
  }

  const toolbar = createToolbarElement(doc);
  doc.body.appendChild(toolbar);

  const status = doc.createElement("div");
  status.id = "docmost-ai-status";
  status.style.position = "fixed";
  status.style.bottom = "16px";
  status.style.right = "16px";
  status.style.padding = "8px 16px";
  status.style.background = "#1a1a2e";
  status.style.color = "#e0e0e0";
  status.style.borderRadius = "6px";
  status.style.fontSize = "13px";
  status.style.zIndex = "9999";
  status.style.pointerEvents = "none";
  doc.body.appendChild(status);

  toolbar.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest("button");
    if (!btn?.dataset.action) return;
    const selectedText = getSelectedText(doc.defaultView!);
    if (!selectedText) return;
    toolbar.style.display = "none";
    handleAction(btn.dataset.action, selectedText, editor);
  });

  doc.addEventListener("selectionchange", () => {
    const text = getSelectedText(doc.defaultView!);
    if (text.length > 0) {
      const selection = doc.defaultView!.getSelection();
      if (selection && selection.rangeCount > 0) {
        const rect = selection.getRangeAt(0).getBoundingClientRect();
        toolbar.style.top = `${rect.top + doc.defaultView!.scrollY - toolbar.offsetHeight - 8}px`;
        toolbar.style.left = `${rect.left + doc.defaultView!.scrollX}px`;
        toolbar.style.display = "flex";
      }
    } else {
      toolbar.style.display = "none";
    }
  });
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initToolbar(document));
  } else {
    initToolbar(document);
  }
}
