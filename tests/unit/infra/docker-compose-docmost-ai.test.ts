import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { parse } from "yaml";

const ROOT = resolve(__dirname, "../../..");
const composePath = resolve(ROOT, "docker-compose.yml");
const composeContent = readFileSync(composePath, "utf8");
const compose = parse(composeContent);

describe("docker-compose.yml docmost-caddy service", () => {
  const service = compose.services?.["docmost-caddy"];

  it("docmost-caddy service exists", () => {
    expect(service).toBeDefined();
  });

  it("uses docmost profile", () => {
    expect(service?.profiles).toContain("docmost");
  });

  it("maps port 13001", () => {
    const ports = service?.ports?.map(String) ?? [];
    expect(ports.some((p: string) => p.includes("13001"))).toBe(true);
  });

  it("depends on docmost service", () => {
    expect(service?.depends_on).toBeDefined();
    const deps = Object.keys(service?.depends_on ?? {});
    expect(deps).toContain("docmost");
  });

  it("mounts Caddyfile from configs/rtpi-docmost", () => {
    const volumes = service?.volumes ?? [];
    const hasConfig = volumes.some((v: string) =>
      typeof v === "string" && v.includes("rtpi-docmost/caddy/Caddyfile"),
    );
    expect(hasConfig).toBe(true);
  });

  it("mounts dist/docmost-ai as /srv/docmost-ai", () => {
    const volumes = service?.volumes ?? [];
    const hasBundle = volumes.some((v: string) =>
      typeof v === "string" && v.includes("docmost-ai") && v.includes("/srv/docmost-ai"),
    );
    expect(hasBundle).toBe(true);
  });

  it("is on rtpi-network", () => {
    const networks = service?.networks ?? [];
    expect(networks).toContain("rtpi-network");
  });

  it("container name is rtpi-docmost-caddy", () => {
    expect(service?.container_name).toBe("rtpi-docmost-caddy");
  });
});

describe("docker-compose.yml volumes", () => {
  it("declares docmost-caddy-data volume", () => {
    expect(compose.volumes?.["docmost-caddy-data"]).toBeDefined();
  });
});
