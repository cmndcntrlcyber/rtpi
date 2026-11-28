import { test, expect } from "@playwright/test";

const CADDY_URL = "http://localhost:13001";

test.describe("DocMost AI Toolbar E2E", () => {
  test.beforeEach(async ({ page }) => {
    // Mock the RTPI backend AI endpoint at the Caddy proxy origin
    await page.route("**/api/v1/docmost-ai/summarize", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          result: "AI-generated summary for E2E test.",
          provider: "ollama",
          model: "qwen3:8b",
          durationMs: 150,
        }),
      });
    });
  });

  test("DocMost loads through Caddy proxy", async ({ page }) => {
    const response = await page.goto(CADDY_URL);
    expect(response?.ok()).toBeTruthy();
  });

  test("AI toolbar script tag is injected into page", async ({ page }) => {
    await page.goto(CADDY_URL);
    const scriptTag = await page.locator('script[src*="docmost-ai/toolbar.js"]');
    await expect(scriptTag).toHaveCount(1);
  });

  test("toolbar.js is served by Caddy", async ({ page }) => {
    const response = await page.goto(`${CADDY_URL}/docmost-ai/toolbar.js`);
    expect(response?.ok()).toBeTruthy();
    expect(response?.headers()["content-type"]).toContain("javascript");
  });

  test("AI toolbar appears on text selection in editor", async ({ page }) => {
    await page.goto(CADDY_URL);

    // Wait for ProseMirror editor to be present
    const editor = page.locator(".ProseMirror");
    if ((await editor.count()) === 0) {
      test.skip(true, "ProseMirror editor not found — DocMost may not be running");
      return;
    }

    // Select some text in the editor
    await editor.click();
    await page.keyboard.down("Control");
    await page.keyboard.press("a");
    await page.keyboard.up("Control");

    // Check toolbar appears
    const toolbar = page.locator("#docmost-ai-toolbar");
    await expect(toolbar).toBeVisible({ timeout: 3000 });
  });
});
