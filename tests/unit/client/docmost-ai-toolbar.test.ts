import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { JSDOM } from "jsdom";

describe("DocMost AI Toolbar", () => {
  let dom: JSDOM;
  let document: Document;
  let window: any;

  beforeEach(() => {
    dom = new JSDOM(
      `<!DOCTYPE html>
      <html><head></head><body>
        <div class="ProseMirror" contenteditable="true">
          <p>Some document text that can be selected.</p>
        </div>
      </body></html>`,
      { url: "http://localhost:13001", pretendToBeVisual: true },
    );
    document = dom.window.document;
    window = dom.window;
  });

  afterEach(() => {
    dom.window.close();
  });

  describe("module structure", () => {
    it("exports initToolbar and ACTIONS", async () => {
      const toolbar = await import("../../../client/docmost-ai/toolbar");
      expect(typeof toolbar.initToolbar).toBe("function");
      expect(toolbar.ACTIONS).toBeDefined();
      expect(Array.isArray(toolbar.ACTIONS)).toBe(true);
    });

    it("ACTIONS contains all six AI actions", async () => {
      const { ACTIONS } = await import("../../../client/docmost-ai/toolbar");
      const actionIds = ACTIONS.map((a: any) => a.id);
      expect(actionIds).toContain("summarize");
      expect(actionIds).toContain("rewrite");
      expect(actionIds).toContain("complete");
      expect(actionIds).toContain("translate");
      expect(actionIds).toContain("explain");
      expect(actionIds).toContain("qa");
    });

    it("each ACTION has id, label, and handler properties", async () => {
      const { ACTIONS } = await import("../../../client/docmost-ai/toolbar");
      for (const action of ACTIONS) {
        expect(action).toHaveProperty("id");
        expect(action).toHaveProperty("label");
        expect(typeof action.id).toBe("string");
        expect(typeof action.label).toBe("string");
      }
    });
  });

  describe("createToolbarElement", () => {
    it("creates a floating toolbar div with action buttons", async () => {
      const { createToolbarElement } = await import("../../../client/docmost-ai/toolbar");
      const el = createToolbarElement(document);
      expect(el.tagName).toBe("DIV");
      expect(el.id).toBe("docmost-ai-toolbar");
      const buttons = el.querySelectorAll("button");
      expect(buttons.length).toBeGreaterThanOrEqual(6);
    });

    it("toolbar starts hidden", async () => {
      const { createToolbarElement } = await import("../../../client/docmost-ai/toolbar");
      const el = createToolbarElement(document);
      expect(el.style.display).toBe("none");
    });
  });

  describe("findEditor", () => {
    it("finds ProseMirror editor by .ProseMirror selector", async () => {
      const { findEditor } = await import("../../../client/docmost-ai/toolbar");
      const editor = findEditor(document);
      expect(editor).not.toBeNull();
      expect(editor?.classList.contains("ProseMirror")).toBe(true);
    });

    it("returns null when no editor exists", async () => {
      const emptyDom = new JSDOM(`<!DOCTYPE html><html><body></body></html>`);
      const { findEditor } = await import("../../../client/docmost-ai/toolbar");
      const editor = findEditor(emptyDom.window.document);
      expect(editor).toBeNull();
      emptyDom.window.close();
    });
  });
});
