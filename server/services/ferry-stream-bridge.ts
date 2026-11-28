/**
 * Ferry Stream Bridge — v3.11 WS3
 *
 * Consumes SSE streams from the ferry gateway and translates
 * events into the existing WebSocket event bus via
 * agentWebSocketManager.broadcastEvent(). This bridges
 * real-time nexus-harness execution progress into the RTPI
 * frontend without any frontend transport changes.
 *
 * Connects to all 4 GET-based SSE endpoints:
 * - /ferry/approvals/stream — HITL approval requests
 * - /ferry/notifications — operator notifications
 * - /ferry/situational — 5s situational awareness snapshots
 * - /ferry/swarm — swarm consensus coordination events
 */

import { readFeatureFlags } from "@shared/feature-flags";
import { createLogger } from "../lib/logger";
const log = createLogger("ferry-stream-bridge");

let EventSourceImpl: typeof import("eventsource").default | null = null;

export class FerryStreamBridge {
  private sources: InstanceType<NonNullable<typeof EventSourceImpl>>[] = [];
  private ferryUrl: string;
  private started = false;
  private healthCheckTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.ferryUrl = process.env.NEXUS_FERRY_URL || "http://127.0.0.1:9100";
  }

  async start(): Promise<void> {
    if (this.started) return;

    if (!readFeatureFlags(process.env).ferryBridge) {
      log.info("Ferry stream bridge disabled (FF_FERRY_BRIDGE=false)");
      return;
    }
    if (!process.env.NEXUS_FERRY_URL) {
      log.info("Ferry stream bridge skipped (NEXUS_FERRY_URL not set)");
      return;
    }

    try {
      const mod = await import("eventsource");
      EventSourceImpl = mod.default || (mod as any);
    } catch {
      log.warn("eventsource package not installed — ferry stream bridge disabled. Run: npm install eventsource");
      return;
    }

    const healthy = await this.waitForHealth(3);
    if (!healthy) {
      log.warn("Ferry gateway not reachable after 3 attempts — bridge will retry in 30s");
      this.healthCheckTimer = setInterval(() => this.retryStart(), 30_000);
      return;
    }

    await this.connectAll();
  }

  private async waitForHealth(attempts: number): Promise<boolean> {
    for (let i = 0; i < attempts; i++) {
      try {
        const res = await fetch(`${this.ferryUrl}/ferry/health`, {
          signal: AbortSignal.timeout(3_000),
        });
        if (res.ok) return true;
      } catch {
        // retry
      }
      if (i < attempts - 1) await new Promise(r => setTimeout(r, 2_000));
    }
    return false;
  }

  private async retryStart(): Promise<void> {
    const healthy = await this.waitForHealth(1);
    if (healthy) {
      if (this.healthCheckTimer) {
        clearInterval(this.healthCheckTimer);
        this.healthCheckTimer = null;
      }
      await this.connectAll();
    }
  }

  private async connectAll(): Promise<void> {
    const { agentWebSocketManager } = await import("./agent-websocket-manager");

    this.connectSSE("/ferry/approvals/stream", (data) => {
      agentWebSocketManager.broadcastEvent({
        type: "approval_request",
        eventId: data.approval_id || `ferry-approval-${Date.now()}`,
        data: { ...data, source: "ferry" },
        timestamp: new Date().toISOString(),
      });
    });

    this.connectSSE("/ferry/notifications", (data) => {
      agentWebSocketManager.broadcastEvent({
        type: "agent_activity",
        eventId: data.id || `ferry-notification-${Date.now()}`,
        data: { ...data, source: "ferry", subtype: "notification" },
        timestamp: new Date().toISOString(),
      });
    });

    this.connectSSE("/ferry/situational", (data) => {
      agentWebSocketManager.broadcastEvent({
        type: "agent_activity",
        eventId: `ferry-sa-${Date.now()}`,
        data: { ...data, source: "ferry", subtype: "situational_awareness" },
        timestamp: new Date().toISOString(),
      });
    });

    this.connectSSE("/ferry/swarm", (data) => {
      agentWebSocketManager.broadcastEvent({
        type: "workflow_update",
        eventId: data.round_id || `ferry-swarm-${Date.now()}`,
        data: { ...data, source: "ferry", subtype: "swarm_coordinate" },
        timestamp: new Date().toISOString(),
      });
    });

    this.started = true;
    log.info(`Ferry stream bridge connected to ${this.ferryUrl} (4 SSE streams)`);
  }

  private connectSSE(path: string, handler: (data: any) => void): void {
    if (!EventSourceImpl) return;

    const url = `${this.ferryUrl}${path}`;
    const source = new EventSourceImpl(url);

    source.onmessage = (evt: any) => {
      try {
        handler(JSON.parse(evt.data));
      } catch (e) {
        log.warn(`Parse error on ${path}: ${e}`);
      }
    };

    source.onerror = () => {
      log.debug(`SSE ${path} reconnecting (auto-handled by EventSource)`);
    };

    this.sources.push(source);
  }

  stop(): void {
    for (const s of this.sources) {
      s.close();
    }
    this.sources = [];
    if (this.healthCheckTimer) {
      clearInterval(this.healthCheckTimer);
      this.healthCheckTimer = null;
    }
    this.started = false;
  }
}

export const ferryStreamBridge = new FerryStreamBridge();
