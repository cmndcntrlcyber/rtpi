import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";

const ROOT = resolve(__dirname, "../../..");
const caddyfilePath = resolve(ROOT, "configs/rtpi-docmost/caddy/Caddyfile");
const dockerfilePath = resolve(ROOT, "docker/docmost-caddy/Dockerfile");

describe("DocMost Caddy proxy infrastructure", () => {
  describe("Caddyfile", () => {
    it("exists at configs/rtpi-docmost/caddy/Caddyfile", () => {
      expect(existsSync(caddyfilePath)).toBe(true);
    });

    const caddyfile = existsSync(caddyfilePath) ? readFileSync(caddyfilePath, "utf8") : "";

    it("listens on port 13001", () => {
      expect(caddyfile).toMatch(/:13001/);
    });

    it("reverse proxies to docmost:3000", () => {
      expect(caddyfile).toMatch(/reverse_proxy\s+docmost:3000/);
    });

    it("injects the AI toolbar script into </head>", () => {
      expect(caddyfile).toMatch(/toolbar\.js/);
      expect(caddyfile).toMatch(/<\/head>/);
    });

    it("proxies /api/v1/docmost-ai/* to RTPI backend", () => {
      expect(caddyfile).toMatch(/\/api\/v1\/docmost-ai/);
      expect(caddyfile).toMatch(/reverse_proxy/);
    });

    it("serves /docmost-ai/* as static files", () => {
      expect(caddyfile).toMatch(/\/docmost-ai\//);
      expect(caddyfile).toMatch(/file_server/);
    });

    it("includes security headers matching SysReptor pattern", () => {
      expect(caddyfile).toMatch(/X-Content-Type-Options\s+nosniff/);
      expect(caddyfile).toMatch(/X-Frame-Options\s+SAMEORIGIN/);
      expect(caddyfile).toMatch(/Strict-Transport-Security/);
    });
  });

  describe("Dockerfile", () => {
    it("exists at docker/docmost-caddy/Dockerfile", () => {
      expect(existsSync(dockerfilePath)).toBe(true);
    });

    const dockerfile = existsSync(dockerfilePath) ? readFileSync(dockerfilePath, "utf8") : "";

    it("builds caddy with replace-response module", () => {
      expect(dockerfile).toMatch(/xcaddy\s+build/);
      expect(dockerfile).toMatch(/replace-response/);
    });

    it("uses multi-stage build", () => {
      expect(dockerfile).toMatch(/FROM.*builder/);
      expect(dockerfile).toMatch(/COPY\s+--from=builder/);
    });
  });
});
