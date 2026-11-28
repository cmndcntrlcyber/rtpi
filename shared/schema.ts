import {
  pgTable,
  text,
  timestamp,
  uuid,
  integer,
  bigint,
  boolean,
  json,
  pgEnum,
  real,
  uniqueIndex,
  index,
  customType,
  foreignKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// Custom pgvector column type for embedding storage
const vector = customType<{ data: number[]; dpiData: string }>({
  dataType() {
    return "vector(2560)";
  },
  toDriver(value: number[]): string {
    return `[${value.join(",")}]`;
  },
  fromDriver(value: unknown): number[] {
    if (typeof value === "string") {
      return JSON.parse(value.replace("(", "[").replace(")", "]"));
    }
    return value as number[];
  },
});

// Postgres full-text tsvector. Declared so drizzle-kit sees generated FTS
// columns (e.g. knowledge_base.search_vector) as already-present — without it,
// `db:push` proposes to DROP them, which is destructive (the column carries the
// search index for every row).
const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

// ============================================================================
// ENUMERATIONS
// ============================================================================

export const userRoleEnum = pgEnum("user_role", ["admin", "operator", "viewer"]);
export const authMethodEnum = pgEnum("auth_method", ["local", "google_oauth", "certificate", "api_key", "cloudflare_access"]);
export const operationStatusEnum = pgEnum("operation_status", ["planning", "active", "paused", "completed", "cancelled"]);
export const targetTypeEnum = pgEnum("target_type", ["ip", "domain", "url", "network", "range"]);
export const severityEnum = pgEnum("severity", ["critical", "high", "medium", "low", "informational"]);
export const agentTypeEnum = pgEnum("agent_type", ["openai", "anthropic", "ollama", "mcp_server", "custom"]);
export const agentStatusEnum = pgEnum("agent_status", ["idle", "running", "error", "stopped"]);
export const containerStatusEnum = pgEnum("container_status", ["running", "stopped", "paused", "restarting", "dead"]);
export const assetTypeEnum = pgEnum("asset_type", ["host", "domain", "ip", "network", "url", "technology", "asn", "email", "storage_bucket"]);
export const discoveryMethodEnum = pgEnum("discovery_method", ["bbot", "nuclei", "nmap", "manual", "import"]);
export const assetStatusEnum = pgEnum("asset_status", ["active", "down", "unreachable"]);
export const scanStatusEnum = pgEnum("scan_status", ["pending", "running", "completed", "failed", "cancelled"]);

// rust-nexus enums
export const implantTypeEnum = pgEnum("implant_type", ["reconnaissance", "exploitation", "exfiltration", "general"]);
export const implantStatusEnum = pgEnum("implant_status", ["registered", "connected", "idle", "busy", "disconnected", "terminated"]);
export const rustNexusTaskTypeEnum = pgEnum("rust_nexus_task_type", [
  "shell_command",
  "file_transfer",
  "process_execution",
  "network_scan",
  "credential_harvest",
  "privilege_escalation",
  "lateral_movement",
  "data_collection",
  "persistence",
  "custom",
]);
export const rustNexusTaskStatusEnum = pgEnum("rust_nexus_task_status", ["queued", "assigned", "running", "completed", "failed", "timeout", "cancelled", "retrying"]);
export const rustNexusCertificateTypeEnum = pgEnum("rust_nexus_certificate_type", ["ca", "server", "client"]);
export const healthStatusEnum = pgEnum("health_status", ["healthy", "degraded", "unhealthy", "critical"]);

// Ollama AI enums
export const ollamaModelStatusEnum = pgEnum("ollama_model_status", ["available", "downloading", "loading", "loaded", "unloaded", "error"]);
export const aiProviderEnum = pgEnum("ai_provider", ["ollama", "openai", "anthropic", "llama.cpp", "vllm"]);
export const docmostAiActionEnum = pgEnum("docmost_ai_action", ["summarize", "rewrite", "complete", "translate", "explain", "qa"]);

// Agent deployment enums
export const agentBuildStatusEnum = pgEnum("agent_build_status", ["pending", "building", "completed", "failed", "cancelled"]);
export const agentPlatformEnum = pgEnum("agent_platform", ["windows", "linux"]);
export const agentArchitectureEnum = pgEnum("agent_architecture", ["x64", "x86", "arm64"]);

// Empire C2 enums
export const empireListenerTypeEnum = pgEnum("empire_listener_type", [
  "http",
  "https",
  "http_foreign",
  "http_hop",
  "http_mapi",
  "onedrive",
  "redirector",
]);
export const empireAgentStatusEnum = pgEnum("empire_agent_status", [
  "active",
  "pending",
  "lost",
  "killed",
]);
export const empireTaskStatusEnum = pgEnum("empire_task_status", [
  "queued",
  "sent",
  "completed",
  "error",
]);

// ATT&CK enums
export const attackObjectTypeEnum = pgEnum("attack_object_type", [
  "technique",
  "tactic",
  "group",
  "software",
  "mitigation",
  "data-source",
  "campaign",
]);
export const attackPlatformEnum = pgEnum("attack_platform", [
  "Windows",
  "macOS",
  "Linux",
  "Cloud",
  "Network",
  "Containers",
  "IaaS",
  "SaaS",
  "Office 365",
  "Azure AD",
  "Google Workspace",
  "PRE",
  "Android",
  "iOS",
  "ESXi",
  "Network Devices",
  "Office Suite",
  "Identity Provider",
  "Engineering Workstation",
  "Field Controller/RTU/PLC/IED",
]);

// Notification enums
export const notificationTypeEnum = pgEnum("notification_type", [
  "scan_complete",
  "vulnerability_found",
  "system_alert",
  "agent_connected",
  "agent_disconnected",
  "task_completed",
  "task_failed",
  "workflow_completed",
  "workflow_failed",
  "harness_evaluation_ready",
  "capability_drift",
]);

// ============================================================================
// AUTHENTICATION & USER MANAGEMENT TABLES (5 tables)
// ============================================================================

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  username: text("username").notNull().unique(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"),
  role: userRoleEnum("role").notNull().default("operator"),
  authMethod: authMethodEnum("auth_method").notNull().default("local"),
  googleId: text("google_id").unique(),
  certificateFingerprint: text("certificate_fingerprint").unique(),
  isActive: boolean("is_active").notNull().default(true),
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  lastLogin: timestamp("last_login"),
  failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  sid: text("sid").primaryKey(),
  sess: json("sess").notNull(),
  expire: timestamp("expire").notNull(),
});

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  resource: text("resource").notNull(),
  resourceId: text("resource_id"),
  details: json("details"),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  success: boolean("success").notNull().default(true),
  retentionDays: integer("retention_days").notNull().default(90),
  timestamp: timestamp("timestamp").notNull().defaultNow(),
});

export const apiKeys = pgTable("api_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  keyHash: text("key_hash").notNull().unique(),
  permissions: json("permissions").notNull().default([]),
  rateLimit: integer("rate_limit").notNull().default(100),
  lastUsed: timestamp("last_used"),
  expiresAt: timestamp("expires_at"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const passwordHistory = pgTable("password_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: notificationTypeEnum("type").notNull(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  metadata: json("metadata"), // Additional context (operation ID, target ID, etc.)
  read: boolean("read").notNull().default(false),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const filterPresets = pgTable("filter_presets", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  context: text("context").notNull(), // "vulnerabilities", "targets", "assets", etc.
  filters: json("filters").notNull(), // Stored filter state (severity, status, search, etc.)
  isShared: boolean("is_shared").notNull().default(false), // Share with team
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ============================================================================
// OPERATIONS MANAGEMENT TABLES (6 tables)
// ============================================================================

export const operations = pgTable("operations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description"),
  status: operationStatusEnum("status").notNull().default("planning"),
  objectives: text("objectives"),
  scope: text("scope"),
  startDate: timestamp("start_date"),
  endDate: timestamp("end_date"),
  ownerId: uuid("owner_id").notNull().references(() => users.id),
  teamMembers: json("team_members").default([]),
  metadata: json("metadata"),

  // Operations Management Enhancement
  hourlyReportingEnabled: boolean("hourly_reporting_enabled").notNull().default(false),
  managementStatus: json("management_status"),
  lastManagerUpdate: timestamp("last_manager_update"),

  // Phase 2: Memory integration
  memoryContextId: uuid("memory_context_id").references(() => memoryContexts.id, { onDelete: "set null" }),
  lastSynthesisAt: timestamp("last_synthesis_at"),
  synthesisSummary: text("synthesis_summary"),

  // Phase 3: Pipeline automation
  pipelineStatus: json("pipeline_status"),
  automationEnabled: boolean("automation_enabled").notNull().default(true),

  // Phase 4: Harness engagement sync
  harnessEngagementId: text("harness_engagement_id"),
  scopeTargets: json("scope_targets").default([]),

  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const targets = pgTable("targets", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  type: targetTypeEnum("type").notNull(),
  value: text("value").notNull(),
  description: text("description"),
  priority: integer("priority").notNull().default(3),
  tags: json("tags").default([]),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  discoveredServices: json("discovered_services"),
  metadata: json("metadata"),

  // Phase 3: Link to discovered assets
  discoveredAssetId: uuid("discovered_asset_id").references(() => discoveredAssets.id, { onDelete: "set null" }),
  autoCreated: boolean("auto_created").notNull().default(false),
  sourceScanId: uuid("source_scan_id").references(() => axScanResults.id, { onDelete: "set null" }),

  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const vulnerabilities = pgTable("vulnerabilities", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  severity: severityEnum("severity").notNull(),
  cvssScore: integer("cvss_score"),
  cvssVector: text("cvss_vector"),
  cveId: text("cve_id"),
  cweId: text("cwe_id"),
  targetId: uuid("target_id").references(() => targets.id, { onDelete: "cascade" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  templateId: uuid("template_id").references(() => vulnerabilityTemplates.id),
  proofOfConcept: text("proof_of_concept"),
  remediation: text("remediation"),
  references: json("references").default([]),
  affectedServices: json("affected_services"),
  exploitability: text("exploitability"),
  impact: text("impact"),
  status: text("status").notNull().default("open"),
  aiGenerated: json("ai_generated").default({}), // Tracks which fields were AI-generated
  discoveredAt: timestamp("discovered_at").notNull().defaultNow(),
  verifiedAt: timestamp("verified_at"),
  remediatedAt: timestamp("remediated_at"),

  // Investigation tracking (v2.3.6.1)
  investigationStatus: text("investigation_status").default("pending"), // pending | investigating | validated | false_positive | inconclusive
  investigationAssignedAt: timestamp("investigation_assigned_at"),
  investigationCompletedAt: timestamp("investigation_completed_at"),
  burpScanReference: text("burp_scan_reference"),
  nucleiTemplateId: uuid("nuclei_template_id"),
  validationEvidence: json("validation_evidence").default({}),
  investigationAgentId: uuid("investigation_agent_id"),

  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("vulnerabilities_op_title_idx").on(table.operationId, table.title),
]);

export const vulnerabilityTemplates = pgTable("vulnerability_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  category: text("category").notNull(), // "web", "network", "mobile", "api", "cloud"
  description: text("description").notNull(),
  severity: severityEnum("severity").notNull(),
  cvssVector: text("cvss_vector"),
  cweId: text("cwe_id"),
  remediationTemplate: text("remediation_template"),
  pocTemplate: text("poc_template"),
  impactTemplate: text("impact_template"),
  exploitabilityTemplate: text("exploitability_template"),
  tags: json("tags").default([]),
  references: json("references").default([]),
  isActive: boolean("is_active").notNull().default(true),
  usageCount: integer("usage_count").notNull().default(0),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const vulnerabilityVersions = pgTable("vulnerability_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  vulnerabilityId: uuid("vulnerability_id").notNull().references(() => vulnerabilities.id, { onDelete: "cascade" }),
  data: json("data").notNull(),
  changedBy: uuid("changed_by").references(() => users.id),
  changeDescription: text("change_description"),
  changeType: text("change_type"), // "create", "update", "ai_generation"
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const agents = pgTable("agents", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  type: agentTypeEnum("type").notNull(),
  status: agentStatusEnum("status").notNull().default("idle"),
  config: json("config"), // Contains: model, systemPrompt, loopEnabled, loopPartnerId, maxLoopIterations, loopExitCondition, flowOrder, enabledTools, mcpServerId
  capabilities: json("capabilities").default([]),
  lastActivity: timestamp("last_activity"),
  tasksCompleted: integer("tasks_completed").notNull().default(0),
  tasksFailed: integer("tasks_failed").notNull().default(0),
  // v2.9.1 Phase 6 — per-agent provider override + tool-choice strategy
  // Values: 'vllm' | 'ollama' | 'openai' | 'anthropic' | null (use registry default).
  inferenceProviderId: text("inference_provider_id"),
  // Values: 'auto' | 'required' | 'none' | a specific tool name (model-dependent).
  toolChoiceStrategy: text("tool_choice_strategy"),
  // v2.9.6 / v2.9.6.2 — joint scaffold (Phase A0)
  // BLAKE3 of the agent's Ed25519 public key, derived from `NodeIdentity` in
  // `nexus-common`. Hex-encoded. Populated at agent creation when mesh or A2A
  // is enabled; null otherwise. Unique so we can look up by peer.
  peerId: text("peer_id").unique(),
  // Routes outbound messages through MatrixA2A's GrpcChannel instead of the
  // default in-DB AgentMessageBus. See ADR 011.
  isA2aEnabled: boolean("is_a2a_enabled").notNull().default(false),
  // Allows the agent to participate in the libp2p mesh (Phase E onward).
  meshEnabled: boolean("mesh_enabled").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Agent-to-ATT&CK Tactic mapping (one tactic per agent)
export const agentTactics = pgTable("agent_tactics", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id").notNull().references(() => agents.id, { onDelete: "cascade" }),
  tacticId: uuid("tactic_id").notNull().references(() => attackTactics.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("agent_tactic_unique_idx").on(table.agentId, table.tacticId),
]);

export const files = pgTable("files", {
  id: uuid("id").primaryKey().defaultRandom(),
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  mimetype: text("mimetype").notNull(),
  size: integer("size").notNull(),
  path: text("path").notNull(),
  uploadedBy: uuid("uploaded_by").notNull().references(() => users.id),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  metadata: json("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ============================================================================
// MCP ORCHESTRATION TABLES (4 tables)
// ============================================================================

export const devices = pgTable("devices", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  deviceId: text("device_id").notNull().unique(),
  certificateFingerprint: text("certificate_fingerprint").notNull(),
  isBlocked: boolean("is_blocked").notNull().default(false),
  lastSeen: timestamp("last_seen"),
  ipAddress: text("ip_address"),
  metadata: json("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const mcpServers = pgTable("mcp_servers", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  deviceId: uuid("device_id").references(() => devices.id, { onDelete: "cascade" }),
  command: text("command").notNull(),
  args: json("args").default([]),
  env: json("env").default({}),
  status: agentStatusEnum("status").notNull().default("stopped"),
  pid: integer("pid"),
  autoRestart: boolean("auto_restart").notNull().default(true),
  maxRestarts: integer("max_restarts").notNull().default(3),
  restartCount: integer("restart_count").notNull().default(0),
  uptime: timestamp("uptime"),
  lastError: text("last_error"),
  // v2.9.1 Phase 5 — liveness probe results (populated by mcp-invoker)
  livenessPath: text("liveness_path"), // optional override for HTTP-based MCP servers
  lastProbeAt: timestamp("last_probe_at"),
  lastProbeOk: boolean("last_probe_ok"),
  // v2.9.3 Phase 1 — stable identifier for managed default servers
  // (e.g. "default:tavily"). NULL for user-created rows. Postgres UNIQUE
  // treats NULLs as distinct, so a plain unique index permits unlimited
  // user rows while constraining the managed catalog to one row per key.
  seedKey: text("seed_key"),
  // Tool-skill generation (FF_TOOL_SKILL_GENERATION). Populated by
  // skill-generator when a Tavily-researched SKILL.md is written for the
  // server. skillSourceHash short-circuits regen when nothing meaningful
  // about the row has changed.
  skillPath: text("skill_path"),
  skillGeneratedAt: timestamp("skill_generated_at"),
  skillSourceHash: text("skill_source_hash"),
  // v3.1.10 — Response time metrics (rolling window)
  avgResponseMs: integer("avg_response_ms"),
  p95ResponseMs: integer("p95_response_ms"),
  metricsCallCount: integer("metrics_call_count").notNull().default(0),
  // v3.1.10 — Capability drift detection
  lastCapabilityHash: text("last_capability_hash"),
  lastCapabilitySnapshot: json("last_capability_snapshot"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("mcp_servers_seed_key_uniq").on(table.seedKey),
]);

export const certificates = pgTable("certificates", {
  id: uuid("id").primaryKey().defaultRandom(),
  deviceId: uuid("device_id").notNull().references(() => devices.id, { onDelete: "cascade" }),
  fingerprint: text("fingerprint").notNull().unique(),
  subject: text("subject").notNull(),
  issuer: text("issuer").notNull(),
  serialNumber: text("serial_number"),
  validFrom: timestamp("valid_from").notNull(),
  validTo: timestamp("valid_to").notNull(),
  isRevoked: boolean("is_revoked").notNull().default(false),
  revokedAt: timestamp("revoked_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/**
 * Operator-uploaded TLS certificates (migration 0047). Distinct from the
 * device-discovered `certificates` table above:
 *  - cert_type 'origin' = admin-only, org-wide TLS terminator cert
 *  - cert_type 'client' = mTLS / client-auth certs, per-user scoping
 * Private keys are AES-256-GCM encrypted via server/utils/encryption.ts;
 * GET endpoints return metadata only and never the decrypted key.
 */
export const infrastructureCertificates = pgTable("infrastructure_certificates", {
  id: uuid("id").primaryKey().defaultRandom(),
  certType: text("cert_type").notNull(), // 'origin' | 'client'
  ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  description: text("description"),
  certPem: text("cert_pem").notNull(),
  keyPemEncrypted: text("key_pem_encrypted"),
  chainPem: text("chain_pem"),
  subject: text("subject"),
  issuer: text("issuer"),
  serialNumber: text("serial_number"),
  fingerprintSha256: text("fingerprint_sha256").notNull(),
  validFrom: timestamp("valid_from", { withTimezone: true }).notNull(),
  validTo: timestamp("valid_to", { withTimezone: true }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revokedBy: uuid("revoked_by").references(() => users.id, { onDelete: "set null" }),
  uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const serverLogs = pgTable("server_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  serverId: uuid("server_id").references(() => mcpServers.id, { onDelete: "cascade" }),
  level: text("level").notNull(),
  message: text("message").notNull(),
  context: json("context"),
  timestamp: timestamp("timestamp").notNull().defaultNow(),
});

// ============================================================================
// INFRASTRUCTURE MONITORING TABLES (2 tables)
// ============================================================================

export const containers = pgTable("containers", {
  id: uuid("id").primaryKey().defaultRandom(),
  containerId: text("container_id").notNull().unique(),
  name: text("name").notNull(),
  image: text("image").notNull(),
  status: containerStatusEnum("status").notNull(),
  ports: json("ports"),
  environment: json("environment"),
  created: timestamp("created").notNull(),
  started: timestamp("started"),
  lastChecked: timestamp("last_checked").notNull().defaultNow(),
});

export const healthChecks = pgTable("health_checks", {
  id: uuid("id").primaryKey().defaultRandom(),
  service: text("service").notNull(),
  status: text("status").notNull(),
  message: text("message"),
  details: json("details"),
  failureCount: integer("failure_count").notNull().default(0),
  lastCheck: timestamp("last_check").notNull().defaultNow(),
  nextCheck: timestamp("next_check"),
});

// ============================================================================
// REPORTS & TEMPLATES TABLES (2 tables)
// ============================================================================

export const reportStatusEnum = pgEnum("report_status", ["draft", "completed", "archived"]);
export const reportFormatEnum = pgEnum("report_format", ["pdf", "docx", "html", "markdown"]);

export const reports = pgTable("reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  type: text("type").notNull(), // "operation_summary", "vulnerability_assessment", etc.
  status: reportStatusEnum("status").notNull().default("draft"),
  format: reportFormatEnum("format").notNull().default("pdf"),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "set null" }),
  templateId: uuid("template_id").references(() => reportTemplates.id),
  content: json("content"),
  generatedBy: uuid("generated_by").notNull().references(() => users.id),
  filePath: text("file_path"),
  fileSize: integer("file_size"),
  generatedAt: timestamp("generated_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const reportTemplates = pgTable("report_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  description: text("description"),
  type: text("type").notNull(), // "operation_summary", "vulnerability_assessment", "bug_bounty", etc.
  format: reportFormatEnum("format").notNull().default("pdf"),
  structure: json("structure").notNull(), // Template structure/sections
  isActive: boolean("is_active").notNull().default(true),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Async PDF render jobs (v2.9.1 Phase 3, FF_PDF_NATIVE)
// One row per render request. Persisted across server restarts so a worker
// can reattach status. file_path is relative to REPORTS_DIR; the cleanup job
// deletes rows + files older than the configured retention.
export const pdfJobStatusEnum = pgEnum("pdf_job_status", [
  "queued",
  "rendering",
  "completed",
  "failed",
]);

export const pdfJobs = pgTable("pdf_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  reportId: uuid("report_id").references(() => reports.id, { onDelete: "cascade" }),
  requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
  status: pdfJobStatusEnum("status").notNull().default("queued"),
  filePath: text("file_path"),
  fileSize: integer("file_size"),
  error: text("error"),
  durationMs: integer("duration_ms"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
});

// ============================================================================
// SECURITY TOOLS TABLE (1 table)
// ============================================================================

export const toolStatusEnum = pgEnum("tool_status", ["available", "running", "stopped", "error"]);
export const workflowStatusEnum = pgEnum("workflow_status", ["pending", "running", "completed", "failed", "cancelled"]);
export const taskStatusEnum = pgEnum("task_status", ["pending", "in_progress", "completed", "failed", "skipped"]);
// Harness optimization evaluator (DMAIC/Lean) — runs after every terminal
// workflow. The row doubles as a durable queue (cf. pdf_jobs).
export const harnessEvaluationStatusEnum = pgEnum("harness_evaluation_status", ["queued", "running", "completed", "failed"]);
export const taskTypeEnum = pgEnum("task_type", [
  "analyze",
  "exploit",
  "report",
  "execute_tools",
  "autonomous_tools",
  "custom",
  // Bug-hunter phase task types (FF_BUG_HUNTER). DB enum extended in
  // migrations/0048_extend_task_type_for_bug_hunter.sql.
  "bug_hunter_scope",
  "bug_hunter_recon",
  "bug_hunter_hunt",
  "bug_hunter_chain",
  "bug_hunter_validate",
  "bug_hunter_capture",
  "bug_hunter_report",
]);

export const securityTools = pgTable("security_tools", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  category: text("category").notNull(), // "reconnaissance", "exploitation", "web_security", etc.
  description: text("description"),
  status: toolStatusEnum("status").notNull().default("available"),
  command: text("command"), // Command to execute tool
  dockerImage: text("docker_image"), // Docker image if containerized
  endpoint: text("endpoint"), // URL if web-based
  configPath: text("config_path"), // Path to config files
  version: text("version"),
  lastUsed: timestamp("last_used"),
  usageCount: integer("usage_count").notNull().default(0),
  metadata: json("metadata"),
  // Tool-skill generation (FF_TOOL_SKILL_GENERATION)
  skillPath: text("skill_path"),
  skillGeneratedAt: timestamp("skill_generated_at"),
  skillSourceHash: text("skill_source_hash"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ============================================================================
// FILE UPLOADS TABLE (for tool uploads like Burp Suite JAR)
// ============================================================================

export const toolUploads = pgTable("tool_uploads", {
  id: uuid("id").primaryKey().defaultRandom(),
  toolId: uuid("tool_id").references(() => securityTools.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  mimetype: text("mimetype").notNull(),
  size: integer("size").notNull(),
  path: text("path").notNull(),
  uploadedBy: uuid("uploaded_by").notNull().references(() => users.id),
  metadata: json("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ============================================================================
// TOOL WORKFLOW DESIGNER (Visual workflow builder for tools)
// ============================================================================

export const toolWorkflows = pgTable("tool_workflows", {
  id: uuid("id").primaryKey().defaultRandom(),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),

  // React Flow data structure
  workflowData: json("workflow_data").notNull().default({
    nodes: [],
    edges: [],
  }),

  // Metadata
  isTemplate: boolean("is_template").default(false),
  isShared: boolean("is_shared").default(false),
  status: text("status").default("draft"), // draft, active, completed
  category: text("category"), // reconnaissance, exploitation, post-exploitation, etc.

  // Execution tracking
  lastExecutedAt: timestamp("last_executed_at"),
  executionCount: integer("execution_count").default(0),

  // Timestamps
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  createdBy: uuid("created_by").notNull().references(() => users.id, { onDelete: "cascade" }),

  // Additional metadata
  metadata: json("metadata").default({}),
});

// ============================================================================
// AGENT WORKFLOW SYSTEM TABLES (3 tables)
// ============================================================================

export const agentWorkflows = pgTable("agent_workflows", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  workflowType: text("workflow_type").notNull(), // 'penetration_test', 'vulnerability_scan', etc.
  targetId: uuid("target_id").references(() => targets.id, { onDelete: "cascade" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  currentAgentId: uuid("current_agent_id").references(() => agents.id),
  currentTaskId: uuid("current_task_id"),
  status: workflowStatusEnum("status").notNull().default("pending"),
  progress: integer("progress").notNull().default(0), // 0-100 percentage
  metadata: json("metadata").default({}),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const workflowTasks = pgTable("workflow_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Polymorphic parent: references agent_workflows.id (agent/ops/distributed
  // orchestrators) OR workflow_instances.id (dynamic orchestrator). Postgres
  // cannot express a polymorphic FK, so this is a soft reference with no FK
  // constraint. See migration 0051. Cleanup is handled at the application layer.
  workflowId: uuid("workflow_id").notNull(),
  agentId: uuid("agent_id").notNull().references(() => agents.id),
  taskType: taskTypeEnum("task_type").notNull(),
  taskName: text("task_name").notNull(),
  status: taskStatusEnum("status").notNull().default("pending"),
  sequenceOrder: integer("sequence_order").notNull(), // Order of execution in workflow
  inputData: json("input_data").default({}),
  outputData: json("output_data").default({}),
  errorMessage: text("error_message"),
  retryCount: integer("retry_count").notNull().default(0),
  maxRetries: integer("max_retries").notNull().default(3),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const workflowLogs = pgTable("workflow_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Polymorphic parent: references agent_workflows.id (agent/ops/distributed
  // orchestrators) OR workflow_instances.id (dynamic orchestrator). Postgres
  // cannot express a polymorphic FK, so this is a soft reference with no FK
  // constraint. See migration 0051. Cleanup is handled at the application layer.
  workflowId: uuid("workflow_id").notNull(),
  taskId: uuid("task_id").references(() => workflowTasks.id, { onDelete: "cascade" }),
  level: text("level").notNull(), // 'info', 'warning', 'error', 'debug'
  message: text("message").notNull(),
  context: json("context").default({}),
  timestamp: timestamp("timestamp").notNull().defaultNow(),
});

// Harness Optimization Evaluations — a native, data-driven port of the
// `harness-optimization-evaluator` agent. One row is enqueued after every
// terminal workflow (completed or failed) and processed by
// server/services/harness-optimization-evaluator.ts. The row doubles as the
// durable job queue: status flows queued → running → completed/failed and is
// recoverable across restarts (cf. pdf_jobs).
export const harnessEvaluations = pgTable("harness_evaluations", {
  id: uuid("id").primaryKey().defaultRandom(),
  workflowId: uuid("workflow_id").notNull().references(() => agentWorkflows.id, { onDelete: "cascade" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "set null" }),
  workflowFinalStatus: text("workflow_final_status").notNull(), // the terminal state the workflow ended in
  status: harnessEvaluationStatusEnum("status").notNull().default("queued"),
  verdict: text("verdict"), // 'effective' | 'partial' | 'ineffective'
  effectivenessScore: integer("effectiveness_score"), // 0-100
  summary: text("summary"), // executive summary
  metrics: json("metrics"), // deterministic CTQ baselines (the KPI normalizer)
  analysis: json("analysis"), // objectiveVerification[], wasteAnalysis, rootCauses[], roadmap[], controlPlan, retrospective
  filePath: text("file_path"), // markdown export path (relative to UPLOAD_DIR)
  fileSize: integer("file_size"),
  generatedBy: text("generated_by"), // inference provider, or 'template' for the fallback
  model: text("model"),
  error: text("error"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
});

// ============================================================================
// SURFACE ASSESSMENT TABLES (5 tables)
// ============================================================================

export const surfaceAssessments = pgTable("surface_assessments", {
  id: uuid("id").primaryKey().defaultRandom(),
  operationId: uuid("operation_id").notNull().references(() => operations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  status: text("status").notNull().default("active"),
  totalAssets: integer("total_assets").notNull().default(0),
  totalServices: integer("total_services").notNull().default(0),
  totalVulnerabilities: integer("total_vulnerabilities").notNull().default(0),
  lastScanAt: timestamp("last_scan_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const discoveredAssets = pgTable("discovered_assets", {
  id: uuid("id").primaryKey().defaultRandom(),
  surfaceAssessmentId: uuid("surface_assessment_id"),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  type: assetTypeEnum("type").notNull(),
  value: text("value").notNull(), // IP, domain, URL
  hostname: text("hostname"),
  ipAddress: text("ip_address"),
  status: assetStatusEnum("status").notNull().default("active"),
  discoveryMethod: discoveryMethodEnum("discovery_method").notNull(),
  operatingSystem: text("operating_system"),
  tags: json("tags").default([]),
  metadata: json("metadata").default({}),

  // Phase 3: Back-reference to auto-created target
  targetId: uuid("target_id").references(() => targets.id, { onDelete: "set null" }),

  discoveredAt: timestamp("discovered_at").notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("discovered_assets_op_type_value_idx").on(table.operationId, table.type, table.value),
  foreignKey({ columns: [table.surfaceAssessmentId], foreignColumns: [surfaceAssessments.id], name: "discovered_assets_surface_asmt_id_fk" }).onDelete("cascade"),
]);

export const discoveredServices = pgTable("discovered_services", {
  id: uuid("id").primaryKey().defaultRandom(),
  assetId: uuid("asset_id").notNull().references(() => discoveredAssets.id, { onDelete: "cascade" }),
  name: text("name").notNull(), // HTTP, SSH, FTP, etc.
  port: integer("port").notNull(),
  protocol: text("protocol").notNull().default("tcp"), // tcp, udp
  version: text("version"),
  banner: text("banner"),
  state: text("state").notNull().default("open"), // open, filtered, closed
  discoveryMethod: discoveryMethodEnum("discovery_method").notNull(),
  metadata: json("metadata").default({}),
  discoveredAt: timestamp("discovered_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("discovered_services_asset_port_proto_idx").on(table.assetId, table.port, table.protocol),
]);

export const axScanResults = pgTable("ax_scan_results", {
  id: uuid("id").primaryKey().defaultRandom(),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  toolName: text("tool_name").notNull(), // bbot, nuclei, xsstrike, etc.
  status: scanStatusEnum("status").notNull().default("pending"),
  targets: json("targets").notNull(), // Array of target URLs/IPs
  config: json("config").default({}),
  results: json("results").default({}),
  assetsFound: integer("assets_found").default(0),
  servicesFound: integer("services_found").default(0),
  vulnerabilitiesFound: integer("vulnerabilities_found").default(0),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  duration: integer("duration"), // seconds
  errorMessage: text("error_message"),
  rawOutput: text("raw_output"), // Raw stdout/stderr from container execution
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const axModuleConfigs = pgTable("ax_module_configs", {
  id: uuid("id").primaryKey().defaultRandom(),
  moduleName: text("module_name").notNull().unique(),
  enabled: boolean("enabled").notNull().default(true),
  config: json("config").notNull().default({}),
  credentials: json("credentials").default({}), // Encrypted API keys, etc.
  rateLimit: integer("rate_limit"),
  timeout: integer("timeout").default(1800000), // 30 min default
  lastUsed: timestamp("last_used"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const scanSchedules = pgTable("scan_schedules", {
  id: uuid("id").primaryKey().defaultRandom(),
  operationId: uuid("operation_id").notNull().references(() => operations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  cronExpression: text("cron_expression").notNull(), // e.g., "0 2 * * 1" (Mondays 2am)
  toolConfig: json("tool_config").notNull(), // { bbot?: BBOTConfig, nuclei?: NucleiConfig }
  targets: json("targets").notNull(), // Array of target URLs/IPs
  enabled: boolean("enabled").notNull().default(true),
  lastRun: timestamp("last_run"),
  nextRun: timestamp("next_run"),
  runCount: integer("run_count").default(0),
  failureCount: integer("failure_count").default(0),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ============================================================================
// TOOL FRAMEWORK TABLES (6 tables)
// Enhancement: Standardized tool configuration, GitHub auto-installer, testing
// ============================================================================

export const toolCategoryEnum = pgEnum("tool_category", [
  "reconnaissance",
  "scanning",
  "exploitation",
  "post-exploitation",
  "wireless",
  "web-application",
  "password-cracking",
  "forensics",
  "social-engineering",
  "reporting",
  "other",
  // Additional categories for specialized tool containers
  "vulnerability",
  "web",
  "network",
  "fuzzing",
  "reverse-engineering",
  "binary-analysis",
  "fingerprinting",
  "cms",
  "azure",
  "active-directory",
  "enumeration",
  "c2",
  "proxy",
  "discovery",
  "security-scanning",
  "web-recon",
  // Categories for cloud, LLM-security, C2-implant, and web-injection tool containers
  "cloud-security",
  "llm-security",
  "c2-implant",
  "web-injection",
]);

export const parameterTypeEnum = pgEnum("parameter_type", [
  "string",
  "number",
  "boolean",
  "array",
  "file",
  "ip-address",
  "cidr",
  "url",
  "port",
  "enum",
]);

export const installMethodEnum = pgEnum("install_method", [
  "apt",
  "pip",
  "npm",
  "go-install",
  "cargo",
  "docker",
  "github-binary",
  "github-source",
  "manual",
]);

export const outputFormatEnum = pgEnum("output_format", [
  "json",
  "xml",
  "csv",
  "text",
  "nmap-xml",
  "custom",
]);

export const toolExecutionStatusEnum = pgEnum("tool_execution_status", [
  "pending",
  "running",
  "completed",
  "failed",
  "timeout",
  "cancelled",
]);

export const installStatusEnum = pgEnum("install_status", [
  "pending",
  "installing",
  "installed",
  "failed",
  "updating",
]);

export const toolRegistry = pgTable("tool_registry", {
  id: uuid("id").primaryKey().defaultRandom(),
  toolId: text("tool_id").unique().notNull(), // Short identifier (e.g., 'nmap', 'metasploit')
  name: text("name").notNull(),
  version: text("version"),
  category: toolCategoryEnum("category").notNull(),
  description: text("description"),

  // Installation
  installMethod: installMethodEnum("install_method").notNull(),
  installCommand: text("install_command"),
  dockerImage: text("docker_image"),
  githubUrl: text("github_url"),
  binaryPath: text("binary_path").notNull(),

  // Configuration (full ToolConfiguration as JSONB)
  config: json("config").notNull().default({}),

  // Container tracking for multi-container tool discovery
  containerName: text("container_name").default("rtpi-tools"),
  containerUser: text("container_user").default("rtpi-tools"),

  // Status
  installStatus: installStatusEnum("install_status").notNull().default("pending"),
  installLog: text("install_log"),
  validationStatus: text("validation_status"), // 'discovered', 'untested', 'tested', 'validated'
  lastValidated: timestamp("last_validated"),

  // Usage statistics (denormalized from toolExecutions for fast reads)
  usageCount: integer("usage_count").notNull().default(0),
  lastUsed: timestamp("last_used"),

  // v2.9.1 Phase 5 — health probe (populated by health-checks service)
  healthCheckCmd: text("health_check_cmd"),
  lastHealthAt: timestamp("last_health_at"),
  lastHealthOk: boolean("last_health_ok"),

  // Metadata
  tags: json("tags").default([]),
  notes: text("notes"),
  homepage: text("homepage"),
  documentation: text("documentation"),

  // R&D artifact link (when tool was promoted from R&D)
  rdArtifactId: uuid("rd_artifact_id"),

  // Tool-skill generation (FF_TOOL_SKILL_GENERATION)
  skillPath: text("skill_path"),
  skillGeneratedAt: timestamp("skill_generated_at"),
  skillSourceHash: text("skill_source_hash"),

  // Timestamps
  installedAt: timestamp("installed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Tool-to-ATT&CK Tactic mapping (many-to-many join table)
export const toolRegistryTactics = pgTable("tool_registry_tactics", {
  id: uuid("id").primaryKey().defaultRandom(),
  toolId: uuid("tool_id").notNull().references(() => toolRegistry.id, { onDelete: "cascade" }),
  tacticId: uuid("tactic_id").notNull().references(() => attackTactics.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("tool_tactic_unique_idx").on(table.toolId, table.tacticId),
]);

// Tool-to-ATT&CK Technique mapping (many-to-many join table, max 3 per tool)
export const toolRegistryTechniques = pgTable("tool_registry_techniques", {
  id: uuid("id").primaryKey().defaultRandom(),
  toolId: uuid("tool_id").notNull().references(() => toolRegistry.id, { onDelete: "cascade" }),
  techniqueId: uuid("technique_id").notNull().references(() => attackTechniques.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("tool_technique_unique_idx").on(table.toolId, table.techniqueId),
]);

export const toolParameters = pgTable("tool_parameters", {
  id: uuid("id").primaryKey().defaultRandom(),
  toolId: uuid("tool_id").notNull().references(() => toolRegistry.id, { onDelete: "cascade" }),

  // Parameter definition
  parameterName: text("parameter_name").notNull(),
  parameterType: parameterTypeEnum("parameter_type").notNull(),
  description: text("description").notNull(),
  required: boolean("required").notNull().default(false),
  defaultValue: text("default_value"),

  // Validation
  validationRegex: text("validation_regex"),
  enumValues: json("enum_values").default([]),

  // UI hints
  placeholder: text("placeholder"),
  helpText: text("help_text"),
  displayOrder: integer("display_order").default(0),

  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const toolExecutions = pgTable("tool_executions", {
  id: uuid("id").primaryKey().defaultRandom(),
  toolId: uuid("tool_id").notNull().references(() => toolRegistry.id, { onDelete: "cascade" }),

  // Context
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  targetId: uuid("target_id").references(() => targets.id, { onDelete: "set null" }),
  agentId: uuid("agent_id").references(() => agents.id, { onDelete: "set null" }),

  // Execution details
  command: text("command").notNull(),
  parameters: json("parameters").default({}),
  status: toolExecutionStatusEnum("status").notNull().default("pending"),

  // Results
  exitCode: integer("exit_code"),
  stdout: text("stdout"),
  stderr: text("stderr"),
  parsedOutput: json("parsed_output"),

  // Performance
  startTime: timestamp("start_time"),
  endTime: timestamp("end_time"),
  durationMs: integer("duration_ms"),
  timeoutMs: integer("timeout_ms").default(300000), // 5 minutes default

  // Metadata
  errorMessage: text("error_message"),
  metadata: json("metadata").default({}),

  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const toolOutputParsers = pgTable("tool_output_parsers", {
  id: uuid("id").primaryKey().defaultRandom(),
  toolId: uuid("tool_id").notNull().references(() => toolRegistry.id, { onDelete: "cascade" }),

  // Parser configuration
  parserName: text("parser_name").notNull(),
  parserType: text("parser_type").notNull(), // 'json', 'xml', 'regex', 'custom'
  outputFormat: outputFormatEnum("output_format").notNull(),

  // Parser implementation
  parserCode: text("parser_code"), // JavaScript/TypeScript parser function
  regexPatterns: json("regex_patterns").default({}),
  jsonPaths: json("json_paths").default({}),
  xmlPaths: json("xml_paths").default({}),

  // Metadata
  description: text("description"),
  exampleInput: text("example_input"),
  exampleOutput: json("example_output"),

  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const githubToolInstallations = pgTable("github_tool_installations", {
  id: uuid("id").primaryKey().defaultRandom(),
  githubUrl: text("github_url").notNull(),
  toolId: uuid("tool_id").references(() => toolRegistry.id, { onDelete: "cascade" }),

  // Analysis results
  repoName: text("repo_name"),
  detectedLanguage: text("detected_language"),
  detectedDependencies: json("detected_dependencies").default([]),
  suggestedInstallMethod: installMethodEnum("suggested_install_method"),

  // Build artifacts
  dockerfileGenerated: text("dockerfile_generated"),
  buildScriptGenerated: text("build_script_generated"),

  // Installation tracking
  installStatus: installStatusEnum("install_status").notNull().default("pending"),
  buildLog: text("build_log"),
  errorMessage: text("error_message"),

  // Timestamps
  analyzedAt: timestamp("analyzed_at"),
  installedAt: timestamp("installed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ============================================================================
// AGENT TOOL BUILDS (GitHub install + create pipelines)
// ============================================================================

export const agentToolBuildStatusEnum = pgEnum("agent_tool_build_status", [
  "pending", "researching", "generating_dockerfile",
  "building_image", "repairing", "starting_container",
  "registering_mcp", "attaching_agent",
  "completed", "failed",
]);

export const agentToolBuildModeEnum = pgEnum("agent_tool_build_mode", [
  "install",
  "create",
]);

export const agentToolBuilds = pgTable("agent_tool_builds", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  mode: agentToolBuildModeEnum("mode").notNull(),
  agentId: uuid("agent_id").notNull().references(() => agents.id),
  githubUrls: json("github_urls").notNull(),
  status: agentToolBuildStatusEnum("status").notNull().default("pending"),
  repoResearch: json("repo_research"),
  generatedDockerfile: text("generated_dockerfile"),
  dockerImageTag: text("docker_image_tag"),
  containerName: text("container_name"),
  mcpServerId: uuid("mcp_server_id").references(() => mcpServers.id),
  currentStep: text("current_step"),
  buildLog: text("build_log"),
  errorMessage: text("error_message"),
  repairAttempts: integer("repair_attempts").notNull().default(0),
  repairHistory: json("repair_history"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const toolTestResults = pgTable("tool_test_results", {
  id: uuid("id").primaryKey().defaultRandom(),
  toolId: uuid("tool_id").notNull().references(() => toolRegistry.id, { onDelete: "cascade" }),

  // Test configuration
  testType: text("test_type").notNull(), // 'syntax', 'execution', 'output-parsing'
  testCommand: text("test_command"),
  expectedExitCode: integer("expected_exit_code"),
  expectedOutput: text("expected_output"),

  // Test results
  passed: boolean("passed").notNull(),
  actualExitCode: integer("actual_exit_code"),
  actualOutput: text("actual_output"),
  errorMessage: text("error_message"),
  executionTimeMs: integer("execution_time_ms"),

  // Metadata
  testedBy: uuid("tested_by").references(() => users.id, { onDelete: "set null" }),
  testedAt: timestamp("tested_at").notNull().defaultNow(),
});

// ============================================================================
// EMPIRE C2 INTEGRATION TABLES (9 tables)
// ============================================================================

export const empireServers = pgTable("empire_servers", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  host: text("host").notNull(),
  port: integer("port").notNull().default(1337),
  restApiUrl: text("rest_api_url").notNull(),
  restApiPort: integer("rest_api_port").notNull().default(1337),
  socketioUrl: text("socketio_url"),
  socketioPort: integer("socketio_port"),
  adminUsername: text("admin_username").notNull().default("empireadmin"),
  adminPasswordHash: text("admin_password_hash").notNull(),
  apiToken: text("api_token"),
  certificatePath: text("certificate_path"),
  isActive: boolean("is_active").default(true),
  version: text("version"),
  status: text("status").default("disconnected"),
  lastHeartbeat: timestamp("last_heartbeat"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  metadata: json("metadata").default({}),
});

export const empireUserTokens = pgTable("empire_user_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  serverId: uuid("server_id").notNull().references(() => empireServers.id, { onDelete: "cascade" }),
  permanentToken: text("permanent_token").notNull(),
  temporaryToken: text("temporary_token"),
  tokenExpiresAt: timestamp("token_expires_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  lastUsed: timestamp("last_used"),
});

export const empireListeners = pgTable("empire_listeners", {
  id: uuid("id").primaryKey().defaultRandom(),
  serverId: uuid("server_id").notNull().references(() => empireServers.id, { onDelete: "cascade" }),
  empireListenerId: text("empire_listener_id").notNull(),
  name: text("name").notNull(),
  listenerType: empireListenerTypeEnum("listener_type").notNull(),
  listenerCategory: text("listener_category"),
  host: text("host").notNull(),
  port: integer("port").notNull(),
  certPath: text("cert_path"),
  stagingKey: text("staging_key"),
  defaultDelay: integer("default_delay").default(5),
  defaultJitter: integer("default_jitter").default(0),
  defaultLostLimit: integer("default_lost_limit").default(60),
  killDate: text("kill_date"),
  workingHours: text("working_hours"),
  redirectTarget: text("redirect_target"),
  proxyUrl: text("proxy_url"),
  proxyUsername: text("proxy_username"),
  proxyPassword: text("proxy_password"),
  userAgent: text("user_agent"),
  headers: text("headers"),
  cookie: text("cookie"),
  isActive: boolean("is_active").default(true),
  status: text("status").default("stopped"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  createdBy: uuid("created_by").references(() => users.id),
  config: json("config").default({}),
});

export const empireStagers = pgTable("empire_stagers", {
  id: uuid("id").primaryKey().defaultRandom(),
  serverId: uuid("server_id").notNull().references(() => empireServers.id, { onDelete: "cascade" }),
  listenerId: uuid("listener_id").references(() => empireListeners.id, { onDelete: "set null" }),
  stagerName: text("stager_name").notNull(),
  stagerType: text("stager_type").notNull(),
  language: text("language").notNull(),
  outputFile: text("output_file"),
  base64Output: text("base64_output"),
  listenerName: text("listener_name"),
  userAgent: text("user_agent"),
  proxyUrl: text("proxy_url"),
  proxyCredentials: text("proxy_credentials"),
  binpath: text("binpath"),
  obfuscate: boolean("obfuscate").default(false),
  obfuscationCommand: text("obfuscation_command"),
  bypassAmsi: boolean("bypass_amsi").default(true),
  bypassUac: boolean("bypass_uac").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  createdBy: uuid("created_by").references(() => users.id),
  config: json("config").default({}),
});

export const empireAgents = pgTable("empire_agents", {
  id: uuid("id").primaryKey().defaultRandom(),
  serverId: uuid("server_id").notNull().references(() => empireServers.id, { onDelete: "cascade" }),
  listenerId: uuid("listener_id").references(() => empireListeners.id, { onDelete: "set null" }),
  targetId: uuid("target_id").references(() => targets.id, { onDelete: "set null" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "set null" }),
  empireAgentId: text("empire_agent_id").notNull(),
  sessionId: text("session_id").notNull(),
  name: text("name").notNull(),
  hostname: text("hostname"),
  internalIp: text("internal_ip"),
  externalIp: text("external_ip"),
  username: text("username"),
  highIntegrity: boolean("high_integrity").default(false),
  processName: text("process_name"),
  processId: integer("process_id"),
  language: text("language"),
  languageVersion: text("language_version"),
  osDetails: text("os_details"),
  architecture: text("architecture"),
  domain: text("domain"),
  status: empireAgentStatusEnum("status").default("pending"),
  checkinTime: timestamp("checkin_time"),
  lastseenTime: timestamp("lastseen_time"),
  delay: integer("delay").default(5),
  jitter: integer("jitter").default(0),
  lostLimit: integer("lost_limit").default(60),
  killDate: text("kill_date"),
  workingHours: text("working_hours"),
  sessionKey: text("session_key"),
  nonce: text("nonce"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  metadata: json("metadata").default({}),
});

export const empireTasks = pgTable("empire_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  serverId: uuid("server_id").notNull().references(() => empireServers.id, { onDelete: "cascade" }),
  agentId: uuid("agent_id").notNull().references(() => empireAgents.id, { onDelete: "cascade" }),
  empireTaskId: text("empire_task_id"),
  taskName: text("task_name").notNull(),
  moduleName: text("module_name"),
  command: text("command").notNull(),
  parameters: json("parameters").default({}),
  status: empireTaskStatusEnum("status").default("queued"),
  results: text("results"),
  userOutput: text("user_output"),
  agentOutput: text("agent_output"),
  errorMessage: text("error_message"),
  queuedAt: timestamp("queued_at").defaultNow(),
  sentAt: timestamp("sent_at"),
  completedAt: timestamp("completed_at"),
  createdBy: uuid("created_by").references(() => users.id),
  metadata: json("metadata").default({}),
});

export const empireModules = pgTable("empire_modules", {
  id: uuid("id").primaryKey().defaultRandom(),
  serverId: uuid("server_id").notNull().references(() => empireServers.id, { onDelete: "cascade" }),
  moduleName: text("module_name").notNull(),
  modulePath: text("module_path").notNull(),
  language: text("language").notNull(),
  category: text("category"),
  description: text("description"),
  background: boolean("background").default(false),
  outputExtension: text("output_extension"),
  needsAdmin: boolean("needs_admin").default(false),
  opsecSafe: boolean("opsec_safe").default(true),
  software: text("software"),
  options: json("options").default({}),
  comments: text("comments"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const empireCredentials = pgTable("empire_credentials", {
  id: uuid("id").primaryKey().defaultRandom(),
  serverId: uuid("server_id").notNull().references(() => empireServers.id, { onDelete: "cascade" }),
  agentId: uuid("agent_id").references(() => empireAgents.id, { onDelete: "set null" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "set null" }),
  empireCredentialId: text("empire_credential_id"),
  credType: text("cred_type").notNull(),
  domain: text("domain"),
  username: text("username").notNull(),
  password: text("password"),
  ntlmHash: text("ntlm_hash"),
  sha256Hash: text("sha256_hash"),
  host: text("host"),
  os: text("os"),
  sid: text("sid"),
  notes: text("notes"),
  harvestedAt: timestamp("harvested_at").defaultNow(),
  createdAt: timestamp("created_at").defaultNow(),
  metadata: json("metadata").default({}),
});

export const empireEvents = pgTable("empire_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  serverId: uuid("server_id").notNull().references(() => empireServers.id, { onDelete: "cascade" }),
  agentId: uuid("agent_id").references(() => empireAgents.id, { onDelete: "set null" }),
  eventType: text("event_type").notNull(),
  eventName: text("event_name").notNull(),
  message: text("message"),
  username: text("username"),
  timestamp: timestamp("timestamp").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  eventData: json("event_data").default({}),
});

// ============================================================================
// SLIVER C2 TABLES
// ============================================================================

export const sliverSessionStatusEnum = pgEnum("sliver_session_status", [
  "active", "dormant", "killed", "disconnected",
]);

export const sliverSessions = pgTable("sliver_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: text("session_id").notNull().unique(),
  name: text("name"),
  hostname: text("hostname"),
  username: text("username"),
  os: text("os"),
  arch: text("arch"),
  transport: text("transport"),
  remoteAddress: text("remote_address"),
  pid: integer("pid"),
  filename: text("filename"),
  lastCheckin: timestamp("last_checkin"),
  status: sliverSessionStatusEnum("status").default("active"),
  isBeacon: boolean("is_beacon").default(false),
  beaconInterval: integer("beacon_interval"),
  metadata: json("metadata").default({}),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const sliverTasks = pgTable("sliver_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: text("session_id").notNull(),
  command: text("command").notNull(),
  parameters: json("parameters").default({}),
  status: empireTaskStatusEnum("status").default("queued"),
  results: text("results"),
  errorMessage: text("error_message"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
  completedAt: timestamp("completed_at"),
});

// ============================================================================
// MITRE ATT&CK INTEGRATION TABLES (10 tables)
// ============================================================================

export const attackTactics = pgTable("attack_tactics", {
  id: uuid("id").primaryKey().defaultRandom(),
  attackId: text("attack_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  shortName: text("short_name"),
  xMitreShortname: text("x_mitre_shortname"),
  stixId: text("stix_id").unique(),
  created: timestamp("created"),
  modified: timestamp("modified"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  metadata: json("metadata").default({}),
});

export const attackTechniques = pgTable("attack_techniques", {
  id: uuid("id").primaryKey().defaultRandom(),
  attackId: text("attack_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  isSubtechnique: boolean("is_subtechnique").default(false),
  parentTechniqueId: uuid("parent_technique_id").references((): any => attackTechniques.id, { onDelete: "set null" }),
  stixId: text("stix_id").unique(),
  killChainPhases: text("kill_chain_phases").array(),
  platforms: attackPlatformEnum("platforms").array(),
  permissionsRequired: text("permissions_required").array(),
  effectivePermissions: text("effective_permissions").array(),
  defenseBypassed: text("defense_bypassed").array(),
  dataSources: text("data_sources").array(),
  detection: text("detection"),
  version: text("version"),
  created: timestamp("created"),
  modified: timestamp("modified"),
  deprecated: boolean("deprecated").default(false),
  revoked: boolean("revoked").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  metadata: json("metadata").default({}),
  externalReferences: json("external_references").default([]),
  xMitreVersion: text("x_mitre_version"),
  xMitreDetection: text("x_mitre_detection"),
  xMitreDataSources: text("x_mitre_data_sources").array(),
  xMitreContributors: text("x_mitre_contributors").array(),
  xMitrePlatforms: text("x_mitre_platforms").array(),
  xMitreIsSubtechnique: boolean("x_mitre_is_subtechnique").default(false),
  xMitreImpactType: text("x_mitre_impact_type").array(),
});

export const attackGroups = pgTable("attack_groups", {
  id: uuid("id").primaryKey().defaultRandom(),
  attackId: text("attack_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  aliases: text("aliases").array(),
  stixId: text("stix_id").unique(),
  version: text("version"),
  created: timestamp("created"),
  modified: timestamp("modified"),
  deprecated: boolean("deprecated").default(false),
  revoked: boolean("revoked").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  metadata: json("metadata").default({}),
  externalReferences: json("external_references").default([]),
  xMitreVersion: text("x_mitre_version"),
  xMitreContributors: text("x_mitre_contributors").array(),
});

export const attackSoftware = pgTable("attack_software", {
  id: uuid("id").primaryKey().defaultRandom(),
  attackId: text("attack_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  softwareType: text("software_type"),
  aliases: text("aliases").array(),
  platforms: attackPlatformEnum("platforms").array(),
  stixId: text("stix_id").unique(),
  version: text("version"),
  created: timestamp("created"),
  modified: timestamp("modified"),
  deprecated: boolean("deprecated").default(false),
  revoked: boolean("revoked").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  metadata: json("metadata").default({}),
  externalReferences: json("external_references").default([]),
  xMitreVersion: text("x_mitre_version"),
  xMitreContributors: text("x_mitre_contributors").array(),
  xMitrePlatforms: text("x_mitre_platforms").array(),
});

export const attackMitigations = pgTable("attack_mitigations", {
  id: uuid("id").primaryKey().defaultRandom(),
  attackId: text("attack_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  stixId: text("stix_id").unique(),
  version: text("version"),
  created: timestamp("created"),
  modified: timestamp("modified"),
  deprecated: boolean("deprecated").default(false),
  revoked: boolean("revoked").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  metadata: json("metadata").default({}),
  externalReferences: json("external_references").default([]),
  xMitreVersion: text("x_mitre_version"),
});

export const attackDataSources = pgTable("attack_data_sources", {
  id: uuid("id").primaryKey().defaultRandom(),
  attackId: text("attack_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  stixId: text("stix_id").unique(),
  platforms: attackPlatformEnum("platforms").array(),
  collectionLayers: text("collection_layers").array(),
  dataComponents: json("data_components").default([]),
  version: text("version"),
  created: timestamp("created"),
  modified: timestamp("modified"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  metadata: json("metadata").default({}),
  externalReferences: json("external_references").default([]),
  xMitreVersion: text("x_mitre_version"),
});

export const attackCampaigns = pgTable("attack_campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  attackId: text("attack_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  aliases: text("aliases").array(),
  firstSeen: timestamp("first_seen"),
  lastSeen: timestamp("last_seen"),
  stixId: text("stix_id").unique(),
  version: text("version"),
  created: timestamp("created"),
  modified: timestamp("modified"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  metadata: json("metadata").default({}),
  externalReferences: json("external_references").default([]),
  xMitreVersion: text("x_mitre_version"),
  xMitreFirstSeenCitation: text("x_mitre_first_seen_citation"),
  xMitreLastSeenCitation: text("x_mitre_last_seen_citation"),
});

export const attackRelationships = pgTable("attack_relationships", {
  id: uuid("id").primaryKey().defaultRandom(),
  stixId: text("stix_id").unique(),
  relationshipType: text("relationship_type").notNull(),
  sourceType: attackObjectTypeEnum("source_type").notNull(),
  sourceRef: text("source_ref").notNull(),
  targetType: attackObjectTypeEnum("target_type").notNull(),
  targetRef: text("target_ref").notNull(),
  description: text("description"),
  created: timestamp("created"),
  modified: timestamp("modified"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  metadata: json("metadata").default({}),
});

export const operationAttackMapping = pgTable("operation_attack_mapping", {
  id: uuid("id").primaryKey().defaultRandom(),
  operationId: uuid("operation_id").notNull().references(() => operations.id, { onDelete: "cascade" }),
  techniqueId: uuid("technique_id").notNull().references(() => attackTechniques.id, { onDelete: "cascade" }),
  tacticId: uuid("tactic_id").references(() => attackTactics.id, { onDelete: "set null" }),
  status: text("status").default("planned"),
  coveragePercentage: integer("coverage_percentage").default(0),
  evidenceText: text("evidence_text"),
  notes: text("notes"),
  executedAt: timestamp("executed_at"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  metadata: json("metadata").default({}),
});

export const attackTechniqueTactics = pgTable("attack_technique_tactics", {
  id: uuid("id").primaryKey().defaultRandom(),
  techniqueId: uuid("technique_id").notNull().references(() => attackTechniques.id, { onDelete: "cascade" }),
  tacticId: uuid("tactic_id").notNull().references(() => attackTactics.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow(),
});

export const attackFlows = pgTable("attack_flows", {
  id: uuid("id").primaryKey().defaultRandom(),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),

  // React Flow data structure
  flowData: json("flow_data").notNull().default({
    nodes: [],
    edges: [],
  }),

  // Metadata
  isTemplate: boolean("is_template").default(false),
  isShared: boolean("is_shared").default(false),
  status: text("status").default("draft"), // draft, active, completed

  // Timestamps
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  createdBy: uuid("created_by").notNull().references(() => users.id, { onDelete: "cascade" }),

  // Additional metadata
  metadata: json("metadata").default({}),
});

// ============================================================================
// Kasm Workspaces Integration
// ============================================================================

export const kasmWorkspaces = pgTable("kasm_workspaces", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "set null" }),

  // Workspace configuration
  workspaceType: text("workspace_type").notNull(), // 'vscode', 'burp', 'kali', 'firefox', 'empire'
  workspaceName: text("workspace_name"),

  // Kasm identifiers
  kasmSessionId: text("kasm_session_id").notNull().unique(),
  kasmContainerId: text("kasm_container_id"),
  kasmUserId: text("kasm_user_id"),

  // Status and access
  status: text("status").notNull().default("starting"), // 'starting', 'running', 'stopped', 'failed'
  accessUrl: text("access_url"),
  internalIp: text("internal_ip"),

  // Resource limits
  cpuLimit: text("cpu_limit").default("2"), // CPU cores
  memoryLimit: text("memory_limit").default("4096M"), // Memory limit

  // Lifecycle management
  createdAt: timestamp("created_at").defaultNow(),
  startedAt: timestamp("started_at"),
  lastAccessed: timestamp("last_accessed"),
  expiresAt: timestamp("expires_at").notNull(),
  terminatedAt: timestamp("terminated_at"),

  // Metadata
  metadata: json("metadata").default({}),
  errorMessage: text("error_message"),

  createdBy: uuid("created_by").references(() => users.id),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const kasmSessions = pgTable("kasm_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id").references(() => kasmWorkspaces.id, { onDelete: "cascade" }),

  // Session tracking
  sessionToken: text("session_token").unique(),
  kasmSessionId: text("kasm_session_id"),

  // Activity tracking
  lastActivity: timestamp("last_activity").defaultNow(),
  activityCount: integer("activity_count").default(0),

  // Connection info
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),

  // Session lifecycle
  createdAt: timestamp("created_at").defaultNow(),
  expiresAt: timestamp("expires_at").notNull(),
  terminatedAt: timestamp("terminated_at"),

  metadata: json("metadata").default({}),
});

// ============================================================================
// RUST-NEXUS AGENTIC IMPLANTS INTEGRATION (5 tables)
// ============================================================================

export const rustNexusImplants = pgTable("rust_nexus_implants", {
  id: uuid("id").primaryKey().defaultRandom(),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),

  // Implant Identity
  implantName: text("implant_name").notNull().unique(),
  implantType: implantTypeEnum("implant_type").notNull(),
  version: text("version").notNull(),

  // Target System Information
  hostname: text("hostname").notNull(),
  osType: text("os_type").notNull(),
  osVersion: text("os_version"),
  architecture: text("architecture").notNull(), // 'x86', 'x64', 'arm', 'arm64'
  ipAddress: text("ip_address"),
  macAddress: text("mac_address"),

  // Connection Status
  status: implantStatusEnum("status").notNull().default("registered"),
  lastHeartbeat: timestamp("last_heartbeat"),
  connectionQuality: integer("connection_quality").default(100),

  // Authentication
  certificateSerial: text("certificate_serial").notNull().unique(),
  certificateFingerprint: text("certificate_fingerprint").notNull(),
  authToken: text("auth_token").notNull(),

  // Capabilities
  capabilities: json("capabilities").default([]),
  maxConcurrentTasks: integer("max_concurrent_tasks").default(3),

  // AI Configuration
  aiProvider: text("ai_provider"), // 'openai', 'anthropic', 'local-llama', 'proxy'
  aiModel: text("ai_model"),
  autonomyLevel: integer("autonomy_level").default(1),

  // Statistics
  totalTasksCompleted: integer("total_tasks_completed").default(0),
  totalTasksFailed: integer("total_tasks_failed").default(0),
  totalBytesTransferred: integer("total_bytes_transferred").default(0),
  averageResponseTimeMs: integer("average_response_time_ms"),

  // Metadata
  metadata: json("metadata").default({}),
  tags: text("tags").array().default([]),

  // Timestamps
  registeredAt: timestamp("registered_at").notNull().defaultNow(),
  firstConnectionAt: timestamp("first_connection_at"),
  lastConnectionAt: timestamp("last_connection_at"),
  terminatedAt: timestamp("terminated_at"),

  // Audit
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const rustNexusTasks = pgTable("rust_nexus_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  implantId: uuid("implant_id").notNull().references(() => rustNexusImplants.id, { onDelete: "cascade" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  workflowId: uuid("workflow_id").references(() => agentWorkflows.id, { onDelete: "set null" }),

  // Task Definition
  taskType: rustNexusTaskTypeEnum("task_type").notNull(),
  taskName: text("task_name").notNull(),
  taskDescription: text("task_description"),

  // Task Payload
  command: text("command"),
  parameters: json("parameters").default({}),
  environmentVars: json("environment_vars").default({}),

  // Execution Control
  priority: integer("priority").default(5),
  timeoutSeconds: integer("timeout_seconds").default(300),
  retryCount: integer("retry_count").default(0),
  maxRetries: integer("max_retries").default(3),

  // Status Tracking
  status: rustNexusTaskStatusEnum("status").notNull().default("queued"),
  progressPercentage: integer("progress_percentage").default(0),

  // AI Decision Making
  requiresAiApproval: boolean("requires_ai_approval").default(false),
  aiApproved: boolean("ai_approved"),
  aiReasoning: text("ai_reasoning"),

  // Execution Metadata
  assignedAt: timestamp("assigned_at"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  executionTimeMs: integer("execution_time_ms"),

  // Error Handling
  errorMessage: text("error_message"),
  errorStack: text("error_stack"),

  // Dependencies
  dependsOnTaskIds: text("depends_on_task_ids").array().default([]),
  blocksTaskIds: text("blocks_task_ids").array().default([]),

  // Metadata
  metadata: json("metadata").default({}),
  tags: text("tags").array().default([]),

  // Audit
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const rustNexusTaskResults = pgTable("rust_nexus_task_results", {
  id: uuid("id").primaryKey().defaultRandom(),
  taskId: uuid("task_id").notNull().references(() => rustNexusTasks.id, { onDelete: "cascade" }),
  implantId: uuid("implant_id").notNull().references(() => rustNexusImplants.id, { onDelete: "cascade" }),

  // Result Data
  resultType: text("result_type").notNull(), // 'stdout', 'stderr', 'file', 'json', 'binary', 'error'
  resultData: text("result_data"),
  resultJson: json("result_json"),

  // File Results
  filePath: text("file_path"),
  fileSize: integer("file_size"),
  fileHash: text("file_hash"),
  fileMimeType: text("file_mime_type"),

  // Execution Metrics
  exitCode: integer("exit_code"),
  executionTimeMs: integer("execution_time_ms").notNull(),
  memoryUsedMb: integer("memory_used_mb"),
  cpuUsagePercent: integer("cpu_usage_percent"),

  // Output Parsing
  parsedSuccessfully: boolean("parsed_successfully").default(false),
  parsingErrors: text("parsing_errors"),
  extractedData: json("extracted_data"),

  // Security Indicators
  containsCredentials: boolean("contains_credentials").default(false),
  containsSensitiveData: boolean("contains_sensitive_data").default(false),
  securityFlags: text("security_flags").array().default([]),

  // Metadata
  metadata: json("metadata").default({}),

  // Timestamps
  capturedAt: timestamp("captured_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const rustNexusCertificates = pgTable("rust_nexus_certificates", {
  id: uuid("id").primaryKey().defaultRandom(),
  implantId: uuid("implant_id").references(() => rustNexusImplants.id, { onDelete: "cascade" }),

  // Certificate Identity
  certificateType: rustNexusCertificateTypeEnum("certificate_type").notNull(),
  serialNumber: text("serial_number").notNull().unique(),
  fingerprintSha256: text("fingerprint_sha256").notNull().unique(),

  // Subject Information
  commonName: text("common_name").notNull(),
  organization: text("organization"),
  organizationalUnit: text("organizational_unit"),
  country: text("country"),

  // Certificate Data
  certificatePem: text("certificate_pem").notNull(),
  publicKeyPem: text("public_key_pem").notNull(),

  // Validity
  notBefore: timestamp("not_before").notNull(),
  notAfter: timestamp("not_after").notNull(),
  isValid: boolean("is_valid").default(true),

  // Revocation
  revoked: boolean("revoked").default(false),
  revokedAt: timestamp("revoked_at"),
  revocationReason: text("revocation_reason"),
  revokedBy: uuid("revoked_by").references(() => users.id),

  // CA Information
  issuerCommonName: text("issuer_common_name").notNull(),
  issuerFingerprint: text("issuer_fingerprint"),
  caCertificateId: uuid("ca_certificate_id"),

  // Usage Tracking
  lastUsedAt: timestamp("last_used_at"),
  usageCount: integer("usage_count").default(0),

  // Rotation
  rotationScheduledAt: timestamp("rotation_scheduled_at"),
  rotationCompletedAt: timestamp("rotation_completed_at"),
  successorCertificateId: uuid("successor_certificate_id"),

  // Metadata
  metadata: json("metadata").default({}),

  // Audit
  issuedBy: uuid("issued_by").notNull().references(() => users.id),
  issuedAt: timestamp("issued_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const rustNexusTelemetry = pgTable("rust_nexus_telemetry", {
  id: uuid("id").primaryKey().defaultRandom(),
  implantId: uuid("implant_id").notNull().references(() => rustNexusImplants.id, { onDelete: "cascade" }),

  // System Metrics
  cpuUsagePercent: integer("cpu_usage_percent"),
  memoryUsageMb: integer("memory_usage_mb"),
  memoryTotalMb: integer("memory_total_mb"),
  diskUsageGb: integer("disk_usage_gb"),
  diskTotalGb: integer("disk_total_gb"),

  // Network Metrics
  networkLatencyMs: integer("network_latency_ms"),
  networkBandwidthKbps: integer("network_bandwidth_kbps"),
  packetsSent: integer("packets_sent"),
  packetsReceived: integer("packets_received"),
  bytesSent: integer("bytes_sent"),
  bytesReceived: integer("bytes_received"),

  // Process Metrics
  processCount: integer("process_count"),
  threadCount: integer("thread_count"),
  handleCount: integer("handle_count"),
  uptimeSeconds: integer("uptime_seconds"),

  // Task Metrics
  activeTasks: integer("active_tasks").default(0),
  queuedTasks: integer("queued_tasks").default(0),
  completedTasksLastHour: integer("completed_tasks_last_hour").default(0),
  failedTasksLastHour: integer("failed_tasks_last_hour").default(0),

  // Connection Metrics
  connectionDropsCount: integer("connection_drops_count").default(0),
  reconnectionAttempts: integer("reconnection_attempts").default(0),
  lastConnectionError: text("last_connection_error"),

  // Health Status
  healthStatus: healthStatusEnum("health_status").notNull(),
  healthScore: integer("health_score"),
  healthIssues: text("health_issues").array().default([]),

  // Anomaly Detection
  anomalyDetected: boolean("anomaly_detected").default(false),
  anomalyType: text("anomaly_type"),
  anomalySeverity: text("anomaly_severity"), // 'low', 'medium', 'high', 'critical'
  anomalyDescription: text("anomaly_description"),

  // Security Events
  securityEventsCount: integer("security_events_count").default(0),
  lastSecurityEvent: text("last_security_event"),
  lastSecurityEventAt: timestamp("last_security_event_at"),

  // AI Metrics (if implant has local AI)
  aiInferenceCount: integer("ai_inference_count").default(0),
  aiAverageLatencyMs: integer("ai_average_latency_ms"),
  aiErrorCount: integer("ai_error_count").default(0),

  // Custom Metrics
  customMetrics: json("custom_metrics").default({}),

  // Metadata
  metadata: json("metadata").default({}),

  // Timestamps
  collectedAt: timestamp("collected_at").notNull(),
  receivedAt: timestamp("received_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ============================================================================
// OLLAMA AI INTEGRATION TABLES
// Enhancement #08 - Ollama AI
// ============================================================================

export const ollamaModels = pgTable("ollama_models", {
  id: uuid("id").primaryKey().defaultRandom(),
  modelName: text("model_name").notNull().unique(),
  modelTag: text("model_tag").default("latest"),
  modelSize: bigint("model_size", { mode: "number" }), // Size in bytes (>2GB requires bigint)
  parameterSize: text("parameter_size"), // e.g., "8b", "7b"
  quantization: text("quantization"), // e.g., "q4_0", "q8_0"
  downloadedAt: timestamp("downloaded_at").defaultNow(),
  lastUsed: timestamp("last_used"),
  usageCount: integer("usage_count").default(0),
  status: ollamaModelStatusEnum("status").default("available"),
  metadata: json("metadata").default({}),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const aiEnrichmentLogs = pgTable("ai_enrichment_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  vulnerabilityId: uuid("vulnerability_id").references(() => vulnerabilities.id, { onDelete: "cascade" }),
  modelUsed: text("model_used").notNull(), // e.g., "llama3:8b", "qwen2.5-coder:7b", "gpt-4"
  provider: aiProviderEnum("provider").notNull().default("ollama"),
  enrichmentType: text("enrichment_type").notNull(), // e.g., "description", "impact", "remediation", "cve_matching"
  prompt: text("prompt").notNull(),
  response: text("response"),
  tokensUsed: integer("tokens_used"), // Total tokens (prompt + completion)
  promptTokens: integer("prompt_tokens"),
  completionTokens: integer("completion_tokens"),
  durationMs: integer("duration_ms"), // Time taken for inference
  temperature: real("temperature").default(0.7),
  maxTokens: integer("max_tokens"),
  success: boolean("success").default(true),
  errorMessage: text("error_message"),
  metadata: json("metadata").default({}),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const docmostAiLogs = pgTable("docmost_ai_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull(),
  pageId: text("page_id"),
  action: docmostAiActionEnum("action").notNull(),
  provider: aiProviderEnum("provider").notNull(),
  modelUsed: text("model_used").notNull(),
  prompt: text("prompt").notNull(),
  response: text("response"),
  tokensUsed: integer("tokens_used"),
  durationMs: integer("duration_ms"),
  success: boolean("success").notNull().default(true),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ============================================================================
// AGENT DEPLOYMENT TABLES
// Enhancement #04 - Agentic Implants Deployment
// ============================================================================

// Agent builds table - tracks Docker-based compilation jobs
export const agentBuilds = pgTable("agent_builds", {
  id: uuid("id").primaryKey().defaultRandom(),

  // Build configuration
  status: agentBuildStatusEnum("status").notNull().default("pending"),
  platform: agentPlatformEnum("platform").notNull(),
  architecture: agentArchitectureEnum("architecture").notNull().default("x64"),
  features: json("features").default([]), // Cargo feature flags: anti-debug, anti-vm, etc.

  // Build output
  binaryPath: text("binary_path"),
  binarySize: integer("binary_size"),
  binaryHash: text("binary_hash"), // SHA256 hash

  // Build logs and metrics
  buildLog: text("build_log"),
  buildDurationMs: integer("build_duration_ms"),

  // Error handling
  errorMessage: text("error_message"),

  // Metadata
  metadata: json("metadata").default({}),

  // Audit
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
});

// Agent bundles table - stores generated agent packages (binary + certs + config)
export const agentBundles = pgTable("agent_bundles", {
  id: uuid("id").primaryKey().defaultRandom(),

  // Bundle identification
  name: text("name").notNull(),
  platform: agentPlatformEnum("platform").notNull(),
  architecture: agentArchitectureEnum("architecture").notNull().default("x64"),

  // Associated build
  buildId: uuid("build_id").references(() => agentBuilds.id, { onDelete: "set null" }),

  // Certificate info
  certificateId: uuid("certificate_id").references(() => rustNexusCertificates.id, { onDelete: "set null" }),
  certificateSerial: text("certificate_serial").notNull(),
  certificateFingerprint: text("certificate_fingerprint").notNull(),

  // Bundle file
  filePath: text("file_path").notNull(),
  fileSize: integer("file_size").notNull(),
  fileHash: text("file_hash").notNull(), // SHA256 hash

  // Configuration
  controllerUrl: text("controller_url").notNull(),
  implantType: implantTypeEnum("implant_type").default("general"),

  // Status
  isActive: boolean("is_active").notNull().default(true),
  downloadCount: integer("download_count").notNull().default(0),

  // Metadata
  metadata: json("metadata").default({}),

  // Audit
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  expiresAt: timestamp("expires_at"),
});

// Agent download tokens table - shareable download links for customers
export const agentDownloadTokens = pgTable("agent_download_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),

  // Token identification
  token: text("token").notNull().unique(),
  bundleId: uuid("bundle_id").notNull().references(() => agentBundles.id, { onDelete: "cascade" }),

  // Token constraints
  maxDownloads: integer("max_downloads").notNull().default(1),
  currentDownloads: integer("current_downloads").notNull().default(0),
  expiresAt: timestamp("expires_at").notNull(),

  // Access control (optional)
  allowedIpRanges: json("allowed_ip_ranges").default([]), // CIDR ranges

  // Metadata
  description: text("description"),
  metadata: json("metadata").default({}),

  // Audit
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at"),
  revokedAt: timestamp("revoked_at"),
  revokedBy: uuid("revoked_by").references(() => users.id),
});

// ============================================================================
// OFFSEC TEAM R&D TABLES
// ============================================================================

// Research projects table - R&D project tracking
export const researchProjects = pgTable("research_projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description"),
  type: text("type").notNull(), // 'tool_testing', 'vulnerability_research', 'technique_development', 'knowledge_curation', 'poc_development'
  status: text("status").notNull().default("active"), // 'draft', 'active', 'completed', 'archived', 'cancelled'

  // Team Assignment
  leadAgentId: uuid("lead_agent_id").references(() => agents.id),
  assignedAgents: json("assigned_agents").default([]),

  // Project Details
  objectives: text("objectives"),
  successCriteria: text("success_criteria"),
  findings: json("findings").default({}),
  artifacts: json("artifacts").default([]),

  // Source Reference (for vulnerability_research projects)
  sourceVulnerabilityId: uuid("source_vulnerability_id").references(() => vulnerabilities.id, { onDelete: "set null" }),

  // Metadata
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
});

// R&D experiments table - Experiment execution and results
export const rdExperiments = pgTable("rd_experiments", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => researchProjects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),

  // Dispatch type — drives which sub-agent the orchestrator runs. Explicit field
  // replaces brittle name-keyword matching. 'vulnerability_research' | 'poc_development' | 'nuclei_template'
  type: text("type").notNull().default("vulnerability_research"),

  // Experiment Details
  hypothesis: text("hypothesis"),
  methodology: text("methodology"),
  toolsUsed: json("tools_used").default([]),
  targets: json("targets").default([]),

  // Results
  status: text("status").notNull().default("planned"), // 'planned', 'running', 'completed', 'failed', 'cancelled'
  results: json("results").default({}),
  conclusions: text("conclusions"),
  success: boolean("success"),

  // Execution Details
  executedByAgentId: uuid("executed_by_agent_id").references(() => agents.id),
  workflowId: uuid("workflow_id").references(() => agentWorkflows.id),
  executionLog: text("execution_log"),
  errorMessage: text("error_message"),

  // Timing
  createdAt: timestamp("created_at").notNull().defaultNow(),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
});

// R&D artifacts table - Stores generated research docs, POC code, and Nuclei templates
export const rdArtifacts = pgTable("rd_artifacts", {
  id: uuid("id").primaryKey().defaultRandom(),
  experimentId: uuid("experiment_id").notNull().references(() => rdExperiments.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => researchProjects.id, { onDelete: "cascade" }),
  artifactType: text("artifact_type").notNull(), // 'research_document', 'poc_code', 'nuclei_template'
  content: text("content"),
  filePath: text("file_path"),
  filename: text("filename"),
  language: text("language"), // 'python', 'ruby', 'bash', 'powershell', 'javascript', 'yaml'
  metadata: json("metadata").default({}),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Tool library table - R&D tool metadata and testing status
export const toolLibrary = pgTable("tool_library", {
  id: uuid("id").primaryKey().defaultRandom(),
  securityToolId: uuid("security_tool_id").references(() => securityTools.id, { onDelete: "cascade" }),
  researchValue: text("research_value").default("medium"), // 'low', 'medium', 'high', 'critical'
  testingStatus: text("testing_status").default("untested"), // 'untested', 'testing', 'validated', 'deprecated'
  compatibleAgents: json("compatible_agents").default([]),
  requiredCapabilities: text("required_capabilities").array().default([]),
  lastTestedAt: timestamp("last_tested_at"),
  testResults: json("test_results").default({}),
  knownIssues: text("known_issues").array(),
  executionCount: integer("execution_count").default(0),
  successRate: real("success_rate").default(0.0),
  avgExecutionTimeSeconds: integer("avg_execution_time_seconds"),
  usageExamples: json("usage_examples").default([]),
  researchNotes: text("research_notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Knowledge base table — R&D knowledge repository with full-text search and
// pgvector embeddings (2560-dim, matches qwen3-embedding:4b). Table was
// created in migrations/0045_add_knowledge_base.sql; this Drizzle definition
// catches up so callers get typed inserts/queries.
//
// Tag conventions used by the bug-hunter skill importer (FF_BUG_HUNTER):
//   phase:{scope,recon,hunt,chain,validate,capture,report}
//   vuln:{sqli,xss,idor,ssrf,rce,jwt,oauth,saml,...}
//   platform:{m365,okta,aws,gcp,vmware,sharepoint,...}
//   discipline:{web,web3,red-team,wapt,evidence,mindset}
//   mode:{redteam,wapt}
//   chunk:{section,summary,meta}
//   skill:<filename>
export const knowledgeBase = pgTable("knowledge_base", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  summary: text("summary"),

  // Classification
  category: text("category").notNull(),
  tags: text("tags").array().default([]),

  // Source & Attribution
  sourceUrl: text("source_url"),
  author: text("author"),
  publishedDate: timestamp("published_date", { mode: "date" }),

  // Content Type — DB CHECK constrains to: article|tutorial|paper|poc|tool_doc|technique
  contentType: text("content_type").default("article"),

  // MITRE ATT&CK Mapping
  attackTactics: text("attack_tactics").array().default([]),
  attackTechniques: text("attack_techniques").array().default([]),

  // RAG/Embedding Support — 2560-dim, qwen3-embedding:4b output
  embedding: vector("embedding"),
  embeddingModel: text("embedding_model"),

  // Metrics
  viewCount: integer("view_count").default(0),
  usefulnessScore: real("usefulness_score").default(0.0),

  // Relationships
  relatedProjectId: uuid("related_project_id").references(() => researchProjects.id, { onDelete: "set null" }),
  relatedArticles: uuid("related_articles").array().default([]),

  // Metadata
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),

  // Full-text search — GENERATED ALWAYS column (created in
  // 0045_add_knowledge_base.sql). Modeled here ONLY so drizzle-kit doesn't try
  // to drop it; the expression must mirror the migration exactly.
  searchVector: tsvector("search_vector").generatedAlwaysAs(
    sql`setweight(to_tsvector('english', COALESCE(title, '')), 'A') || setweight(to_tsvector('english', COALESCE(summary, '')), 'B') || setweight(to_tsvector('english', COALESCE(content, '')), 'C')`,
  ),
});

// ============================================================================
// OPERATIONS MANAGEMENT ENHANCEMENT TABLES (3 tables)
// ============================================================================

// Enums for operations management
export const reportTypeEnum = pgEnum("report_type", [
  "hourly_status",
  "milestone",
  "roadblock",
  "change_detection",
  "issue_report",
]);

export const managerTaskTypeEnum = pgEnum("manager_task_type", [
  "synthesis",
  "status_update",
  "question_generation",
  "coordination",
  "analysis",
]);

export const questionTypeEnum = pgEnum("question_type", [
  "context",
  "scope",
  "priority",
  "classification",
  "verification",
]);

export const questionStatusEnum = pgEnum("question_status", [
  "pending",
  "answered",
  "dismissed",
  "escalated",
]);

// Agent activity reports - Hourly status reports from page reporters
export const agentActivityReports = pgTable("agent_activity_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id").notNull().references(() => agents.id, { onDelete: "cascade" }),
  agentPageRole: text("agent_page_role").notNull(), // e.g., "dashboard", "operations", "targets"

  // Context
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  targetId: uuid("target_id").references(() => targets.id, { onDelete: "set null" }),

  // Report metadata
  reportType: reportTypeEnum("report_type").notNull().default("hourly_status"),
  reportPeriodStart: timestamp("report_period_start").notNull(),
  reportPeriodEnd: timestamp("report_period_end").notNull(),

  // Report content
  activitySummary: text("activity_summary"),
  keyMetrics: json("key_metrics").default({}),
  pageState: json("page_state").default({}),
  changesDetected: json("changes_detected").default([]),
  issuesReported: json("issues_reported").default([]),
  recommendations: json("recommendations").default([]),

  // Status
  status: text("status").notNull().default("submitted"), // 'submitted', 'reviewed', 'archived'
  generatedAt: timestamp("generated_at").notNull().defaultNow(),
  reviewedAt: timestamp("reviewed_at"),

  // Phase 2: Memory integration
  memoryIds: json("memory_ids").default([]),
  synthesisStatus: text("synthesis_status").default("pending"),
  synthesizedByManagerTaskId: uuid("synthesized_by_manager_task_id"),

  // Metadata
  metadata: json("metadata").default({}),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  foreignKey({ columns: [table.synthesizedByManagerTaskId], foreignColumns: [operationsManagerTasks.id], name: "activity_reports_mgr_task_id_fk" }).onDelete("set null"),
]);

// Operations Manager tasks - Manager coordination activities
export const operationsManagerTasks = pgTable("operations_manager_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  taskType: managerTaskTypeEnum("task_type").notNull(),
  taskName: text("task_name").notNull(),
  taskDescription: text("task_description"),

  // Context
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  managerAgentId: uuid("manager_agent_id").notNull().references(() => agents.id, { onDelete: "cascade" }),

  // Execution
  status: taskStatusEnum("status").notNull().default("pending"),
  priority: integer("priority").default(5),

  // Data
  involvedAgents: json("involved_agents").default([]), // Array of agent IDs that contributed reports
  reportsSynthesized: json("reports_synthesized").default([]), // Array of report IDs synthesized
  inputData: json("input_data").default({}),
  outputData: json("output_data").default({}),
  decisions: json("decisions").default([]), // Array of {decision, reasoning, timestamp}

  // Phase 2: Memory integration
  memoryContext: json("memory_context").default([]),
  storedMemoryIds: json("stored_memory_ids").default([]),
  aiReasoning: text("ai_reasoning"),

  // Timing
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  errorMessage: text("error_message"),

  // Metadata
  metadata: json("metadata").default({}),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Asset questions - User Q&A about discovered assets
export const assetQuestions = pgTable("asset_questions", {
  id: uuid("id").primaryKey().defaultRandom(),
  assetId: uuid("asset_id").references(() => discoveredAssets.id, { onDelete: "cascade" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),

  // Question
  question: text("question").notNull(),
  questionType: questionTypeEnum("question_type").notNull(),
  askedBy: uuid("asked_by").notNull().references(() => agents.id), // Manager agent ID

  // Answer
  answer: text("answer"),
  answerSource: text("answer_source"), // 'user', 'agent', 'automated'
  answeredByUserId: uuid("answered_by_user_id").references(() => users.id),
  answeredByAgentId: uuid("answered_by_agent_id").references(() => agents.id),

  // Supporting data
  evidence: json("evidence").default({}),
  confidence: real("confidence"), // 0.0 - 1.0 confidence score

  // Status
  status: questionStatusEnum("status").notNull().default("pending"),
  followUpQuestions: json("follow_up_questions").default([]),

  // Timing
  askedAt: timestamp("asked_at").notNull().defaultNow(),
  answeredAt: timestamp("answered_at"),
  reviewedAt: timestamp("reviewed_at"),

  // Phase 2: Memory integration
  relevantMemoryIds: json("relevant_memory_ids").default([]),
  answerStoredAsMemoryId: uuid("answer_stored_as_memory_id").references(() => memoryEntries.id, { onDelete: "set null" }),

  // Feedback
  userFeedback: text("user_feedback"),
  helpful: boolean("helpful"),

  // Metadata
  metadata: json("metadata").default({}),
});

// ============================================================================
// V2.1 DYNAMIC WORKFLOW ORCHESTRATOR TABLES (4 tables)
// Enhancement: Autonomous agents with dynamic workflow management
// ============================================================================

export const dependencyTypeEnum = pgEnum("dependency_type", [
  "required",
  "optional",
  "conditional",
]);

export const workflowInstanceStatusEnum = pgEnum("workflow_instance_status", [
  "pending",
  "running",
  "completed",
  "failed",
  "paused",
  "cancelled",
]);

export const agentNodeStatusEnum = pgEnum("agent_node_status", [
  "pending",
  "running",
  "completed",
  "failed",
  "skipped",
]);

// Agent capability definitions - maps agents to their capabilities
export const agentCapabilities = pgTable("agent_capabilities", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id").notNull().references(() => agents.id, { onDelete: "cascade" }),
  capability: text("capability").notNull(), // e.g., 'tool_discovery', 'vulnerability_scanning', 'report_writing'
  inputTypes: json("input_types").default([]), // Data types this agent can consume
  outputTypes: json("output_types").default([]), // Data types this agent produces
  priority: integer("priority").default(0), // Higher priority = preferred for capability
  isEnabled: boolean("is_enabled").notNull().default(true),
  metadata: json("metadata").default({}),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Workflow templates - predefined sequences that can be dynamically modified
export const workflowTemplates = pgTable("workflow_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description"),
  triggerEvent: text("trigger_event"), // e.g., 'operation_created', 'scan_complete', 'manual'
  requiredCapabilities: json("required_capabilities").notNull().default([]), // Capabilities that must be satisfied
  optionalCapabilities: json("optional_capabilities").default([]), // Nice-to-have capabilities
  configuration: json("configuration").default({}), // WorkflowTemplateConfig
  displayOrder: integer("display_order").notNull().default(0), // For ordering workflows in the UI
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Agent dependencies - defines execution order constraints between capabilities
export const agentDependencies = pgTable("agent_dependencies", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id").notNull().references(() => agents.id, { onDelete: "cascade" }),
  dependsOnCapability: text("depends_on_capability").notNull(), // Capability that must complete first
  dependencyType: dependencyTypeEnum("dependency_type").notNull().default("required"),
  condition: json("condition").default({}), // DependencyCondition for conditional dependencies
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Workflow execution instances - tracks running workflows
export const workflowInstances = pgTable("workflow_instances", {
  id: uuid("id").primaryKey().defaultRandom(),
  templateId: uuid("template_id").references(() => workflowTemplates.id, { onDelete: "set null" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  status: workflowInstanceStatusEnum("status").notNull().default("pending"),
  resolvedAgents: json("resolved_agents").default([]), // ResolvedAgentNode[] - agents selected for this instance
  executionGraph: json("execution_graph").default({}), // ExecutionGraph - DAG of task execution
  currentPhase: integer("current_phase").default(0),
  context: json("context").default({}), // Shared context between agents
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ============================================================================
// V2.1 NUCLEI TEMPLATE MANAGEMENT (for Web Hacker Agent)
// ============================================================================

export const nucleiTemplates = pgTable("nuclei_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  templateId: text("template_id").notNull().unique(), // e.g., 'custom-sqli-users-endpoint'
  name: text("name").notNull(),
  severity: severityEnum("severity").notNull(),
  category: text("category"), // 'sqli', 'xss', 'ssrf', etc.

  // Template content
  content: text("content").notNull(), // YAML template content
  filePath: text("file_path"), // Path in container

  // Generation metadata
  isCustom: boolean("is_custom").notNull().default(false),
  generatedByAi: boolean("generated_by_ai").notNull().default(false),
  targetVulnerabilityId: uuid("target_vulnerability_id").references(() => vulnerabilities.id, { onDelete: "set null" }),

  // Validation
  isValidated: boolean("is_validated").notNull().default(false),
  validationResults: json("validation_results").default({}),

  // Usage tracking
  usageCount: integer("usage_count").notNull().default(0),
  successCount: integer("success_count").notNull().default(0),
  lastUsedAt: timestamp("last_used_at"),

  // Metadata
  tags: json("tags").default([]),
  metadata: json("metadata").default({}),

  // Audit
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ============================================================================
// Reporter System Tables
// ============================================================================

// Reporter status enum
export const reporterStatusEnum = pgEnum("reporter_status", [
  "active",
  "polling",
  "idle",
  "paused",
  "error",
]);

// Note: questionStatusEnum is already defined earlier in this file (line ~1944)
// It is reused by the reporterQuestions table below

// Reporter task status enum
export const reporterTaskStatusEnum = pgEnum("reporter_task_status", [
  "pending",
  "in_progress",
  "completed",
  "failed",
  "cancelled",
]);

// Reporters - Each reporter monitors a specific page/site
export const reporters = pgTable("reporters", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id").notNull().references(() => agents.id, { onDelete: "cascade" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "set null" }),

  // Reporter identity
  name: text("name").notNull(),
  pageId: text("page_id").notNull(), // Unique identifier for the page being monitored
  pageUrl: text("page_url"), // URL of the page being monitored
  description: text("description"),

  // Status
  status: reporterStatusEnum("status").notNull().default("idle"),
  lastPollAt: timestamp("last_poll_at"),
  pollIntervalMs: integer("poll_interval_ms").notNull().default(60000), // 1 minute default

  // Data storage
  polledData: json("polled_data").default({}),
  statusContext: json("status_context").default({}),
  dataHistory: json("data_history").default([]), // Historical data snapshots

  // Configuration
  config: json("config").default({}),

  // Statistics
  totalPolls: integer("total_polls").notNull().default(0),
  totalQuestions: integer("total_questions").notNull().default(0),
  totalTasks: integer("total_tasks").notNull().default(0),

  // Metadata
  metadata: json("metadata").default({}),
  tags: text("tags").array().default([]),

  // Audit
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Reporter Questions - Human-in-the-loop question queue
export const reporterQuestions = pgTable("reporter_questions", {
  id: uuid("id").primaryKey().defaultRandom(),
  reporterId: uuid("reporter_id").notNull().references(() => reporters.id, { onDelete: "cascade" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "set null" }),

  // Question content
  question: text("question").notNull(),
  context: json("context").default({}), // Additional context for the question
  priority: integer("priority").notNull().default(5), // 1-10, higher = more urgent

  // Status
  status: questionStatusEnum("status").notNull().default("pending"),

  // Response
  response: text("response"),
  respondedBy: uuid("responded_by").references(() => users.id),
  respondedAt: timestamp("responded_at"),

  // Generated task (if any)
  generatedTaskId: uuid("generated_task_id"),

  // Metadata
  metadata: json("metadata").default({}),

  // Audit
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Reporter Tasks - Tasks assigned to reporters by Operations Manager
export const reporterTasks = pgTable("reporter_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  reporterId: uuid("reporter_id").notNull().references(() => reporters.id, { onDelete: "cascade" }),
  questionId: uuid("question_id").references(() => reporterQuestions.id, { onDelete: "set null" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "set null" }),

  // Task definition
  taskName: text("task_name").notNull(),
  taskDescription: text("task_description"),
  taskType: text("task_type").notNull(), // poll, analyze, report, investigate, etc.
  instructions: text("instructions").notNull(),
  parameters: json("parameters").default({}),

  // Priority and scheduling
  priority: integer("priority").notNull().default(5), // 1-10
  dueAt: timestamp("due_at"),

  // Status
  status: reporterTaskStatusEnum("status").notNull().default("pending"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),

  // Results
  result: json("result").default({}),
  errorMessage: text("error_message"),

  // Retry configuration
  maxRetries: integer("max_retries").notNull().default(3),
  retryCount: integer("retry_count").notNull().default(0),

  // Metadata
  metadata: json("metadata").default({}),

  // Audit
  assignedBy: uuid("assigned_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ============================================================================
// V2.3 MEMORY SYSTEM FOUNDATION (Mem0 Integration)
// Agentic memory infrastructure for contextual knowledge storage and retrieval
// ============================================================================

// Memory system enums
export const memoryContextTypeEnum = pgEnum("memory_context_type", [
  "operation",
  "target",
  "agent",
  "user",
  "workflow",
  "global",
]);

export const memoryTypeEnum = pgEnum("memory_type", [
  "fact",
  "event",
  "insight",
  "pattern",
  "procedure",
  "preference",
]);

export const memoryRelationshipTypeEnum = pgEnum("memory_relationship_type", [
  "related_to",
  "caused_by",
  "depends_on",
  "conflicts_with",
  "supersedes",
  "derived_from",
]);

export const memoryAccessTypeEnum = pgEnum("memory_access_type", [
  "read",
  "write",
  "update",
  "delete",
  "search",
]);

// Memory contexts - links memories to operations, targets, agents, or users
export const memoryContexts = pgTable("memory_contexts", {
  id: uuid("id").primaryKey().defaultRandom(),
  contextType: memoryContextTypeEnum("context_type").notNull(),
  contextId: text("context_id").notNull(),
  contextName: text("context_name").notNull(),
  metadata: json("metadata").default({}),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ============================================================================
// CTI Feeds + Vectorized Knowledge Base (v2.9.1 Phase 7)
// ============================================================================

export const ctiSourceKindEnum = pgEnum("cti_source_kind", [
  "rss",
  "taxii",
  "json",
  "atom",
  "github",
]);

export const ctiSources = pgTable("cti_sources", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  kind: ctiSourceKindEnum("kind").notNull(),
  url: text("url").notNull(),
  // For TAXII: the collection ID. For GitHub: optional path. For RSS: unused.
  collection: text("collection"),
  // Optional headers / auth tokens passed verbatim. Server-side only.
  authHeaders: json("auth_headers"),
  enabled: boolean("enabled").notNull().default(true),
  cadenceSeconds: integer("cadence_seconds").notNull().default(3600),
  lastRunAt: timestamp("last_run_at"),
  lastRunStatus: text("last_run_status"), // "ok" | "partial" | "failed"
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const ctiIngestionRunStatusEnum = pgEnum("cti_ingestion_run_status", [
  "running",
  "ok",
  "partial",
  "failed",
]);

export const ctiIngestionRuns = pgTable("cti_ingestion_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  sourceId: uuid("source_id").notNull().references(() => ctiSources.id, { onDelete: "cascade" }),
  status: ctiIngestionRunStatusEnum("status").notNull().default("running"),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  finishedAt: timestamp("finished_at"),
  itemsSeen: integer("items_seen").notNull().default(0),
  itemsNew: integer("items_new").notNull().default(0),
  itemsUpdated: integer("items_updated").notNull().default(0),
  errorMessage: text("error_message"),
}, (table) => [
  index("cti_runs_source_started_idx").on(table.sourceId, table.startedAt),
]);

export const ctiItems = pgTable("cti_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  sourceId: uuid("source_id").notNull().references(() => ctiSources.id, { onDelete: "cascade" }),
  // Source-defined identifier (TAXII object id, RSS guid, etc.).
  externalId: text("external_id").notNull(),
  title: text("title"),
  summary: text("summary"),
  link: text("link"),
  publishedAt: timestamp("published_at"),
  // Tags can include severity, threat actor, malware family, MITRE technique IDs.
  tags: json("tags").default([]),
  // Original payload (STIX object, RSS item, etc.) for re-processing.
  rawJson: json("raw_json"),
  // Hash of normalized content used for dedup; new ingest with same hash is a no-op.
  contentHash: text("content_hash"),
  // Optional embedding (vector(2560)). NULL when no embedding provider available.
  embedding: vector("embedding"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("cti_items_source_external_idx").on(table.sourceId, table.externalId),
  index("cti_items_published_idx").on(table.publishedAt),
]);

export const stixImportRuns = pgTable("stix_import_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  source: text("source").notNull(), // "atlas" | "attck" | "custom"
  bundleId: text("bundle_id"),
  taxiiCollection: text("taxii_collection"),
  objectsTotal: integer("objects_total").notNull().default(0),
  objectsImported: integer("objects_imported").notNull().default(0),
  objectsSkipped: integer("objects_skipped").notNull().default(0),
  errors: json("errors"),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  finishedAt: timestamp("finished_at"),
}, (table) => [
  index("stix_runs_source_started_idx").on(table.source, table.startedAt),
]);

// ============================================================================
// Memory entries (existing) — referenced by CTI items via tags/metadata
// ============================================================================

// Memory entries - individual memory records with optional vector embeddings
export const memoryEntries = pgTable("memory_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  contextId: uuid("context_id").notNull().references(() => memoryContexts.id, { onDelete: "cascade" }),

  // Memory content
  memoryText: text("memory_text").notNull(),
  memoryType: memoryTypeEnum("memory_type").notNull(),

  // Legacy: JSON-encoded embedding array (kept for backward compatibility during migration)
  embedding: json("embedding"),
  // pgvector native column for indexed similarity search
  embeddingVec: vector("embedding_vec"),

  // Source tracking
  sourceAgentId: uuid("source_agent_id").references(() => agents.id, { onDelete: "set null" }),
  sourceReportId: uuid("source_report_id"),

  // Scoring and access
  relevanceScore: real("relevance_score").notNull().default(1.0),
  accessCount: integer("access_count").notNull().default(0),
  lastAccessedAt: timestamp("last_accessed_at"),

  // Temporal validity
  validFrom: timestamp("valid_from").notNull().defaultNow(),
  validUntil: timestamp("valid_until"),

  // Tags and metadata
  tags: json("tags").default([]),
  metadata: json("metadata").default({}),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Memory relationships - graph edges connecting related memories
export const memoryRelationships = pgTable("memory_relationships", {
  id: uuid("id").primaryKey().defaultRandom(),
  sourceMemoryId: uuid("source_memory_id").notNull().references(() => memoryEntries.id, { onDelete: "cascade" }),
  targetMemoryId: uuid("target_memory_id").notNull().references(() => memoryEntries.id, { onDelete: "cascade" }),
  relationshipType: memoryRelationshipTypeEnum("relationship_type").notNull(),
  strength: real("strength").notNull().default(1.0),
  metadata: json("metadata").default({}),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Memory access logs - audit trail for memory operations
export const memoryAccessLogs = pgTable("memory_access_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  memoryId: uuid("memory_id").notNull().references(() => memoryEntries.id, { onDelete: "cascade" }),
  accessedByAgentId: uuid("accessed_by_agent_id").references(() => agents.id, { onDelete: "set null" }),
  accessedByUserId: uuid("accessed_by_user_id").references(() => users.id, { onDelete: "set null" }),
  accessType: memoryAccessTypeEnum("access_type").notNull(),
  queryText: text("query_text"),
  resultCount: integer("result_count"),
  accessedAt: timestamp("accessed_at").notNull().defaultNow(),
});

// ============================================================================
// V2.3.2 AGENT MESSAGE BUS (Phase 2: Agent System Architecture)
// Inter-agent communication, registry, and message subscriptions
// ============================================================================

// Message bus enums
export const agentMessageTypeEnum = pgEnum("agent_message_type", [
  "report",
  "task",
  "question",
  "response",
  "alert",
  "status",
  "data",
]);

export const messageStatusEnum = pgEnum("message_status", [
  "queued",
  "delivered",
  "read",
  "processed",
  "failed",
  "expired",
]);

export const messagePriorityEnum = pgEnum("message_priority", [
  "critical",
  "high",
  "normal",
  "low",
  "background",
]);

// Agent messages - Inter-agent communication records
export const agentMessages = pgTable("agent_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  messageType: agentMessageTypeEnum("message_type").notNull(),

  // Routing
  fromAgentId: uuid("from_agent_id").notNull().references(() => agents.id, { onDelete: "cascade" }),
  fromAgentRole: text("from_agent_role").notNull(),
  toAgentId: uuid("to_agent_id").references(() => agents.id, { onDelete: "cascade" }),
  toAgentRole: text("to_agent_role"),
  broadcastToRole: text("broadcast_to_role"),

  // Context
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  targetId: uuid("target_id").references(() => targets.id, { onDelete: "set null" }),
  workflowId: uuid("workflow_id").references(() => agentWorkflows.id, { onDelete: "set null" }),

  // Priority
  priority: messagePriorityEnum("priority").notNull().default("normal"),

  // Content
  subject: text("subject").notNull(),
  contentSummary: text("content_summary").notNull(),
  contentData: json("content_data").notNull().default({}),
  contextData: json("context_data").default({}),

  // Memory integration
  relevantMemoryIds: json("relevant_memory_ids").default([]),
  shouldStoreInMemory: boolean("should_store_in_memory").notNull().default(false),
  storedAsMemoryId: uuid("stored_as_memory_id").references(() => memoryEntries.id, { onDelete: "set null" }),
  memoryType: text("memory_type"),

  // Status tracking
  status: messageStatusEnum("status").notNull().default("queued"),
  deliveredAt: timestamp("delivered_at"),
  readAt: timestamp("read_at"),
  processedAt: timestamp("processed_at"),
  expiresAt: timestamp("expires_at"),

  // Metadata
  metadata: json("metadata").default({}),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Agent registry - Tracks active agents and their capabilities
export const agentRegistry = pgTable("agent_registry", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id").notNull().references(() => agents.id, { onDelete: "cascade" }),

  // Agent identity
  agentRole: text("agent_role").notNull(),
  agentType: text("agent_type").notNull(),

  // Capabilities
  capabilities: json("capabilities").default([]),
  messageTypesHandled: json("message_types_handled").default([]),

  // Status
  isActive: boolean("is_active").notNull().default(true),
  lastHeartbeatAt: timestamp("last_heartbeat_at").notNull().defaultNow(),

  // Message queue stats
  queuedMessages: integer("queued_messages").notNull().default(0),
  processedMessages: integer("processed_messages").notNull().default(0),
  failedMessages: integer("failed_messages").notNull().default(0),

  // Configuration
  maxQueueSize: integer("max_queue_size").notNull().default(100),
  processingTimeoutMs: integer("processing_timeout_ms").notNull().default(300000),

  // Metadata
  metadata: json("metadata").default({}),
  registeredAt: timestamp("registered_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Agent message subscriptions - Defines which agents receive which message types
export const agentMessageSubscriptions = pgTable("agent_message_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id").notNull().references(() => agents.id, { onDelete: "cascade" }),

  // Subscription filters
  messageType: agentMessageTypeEnum("message_type"),
  fromAgentRole: text("from_agent_role"),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  priorityFilter: json("priority_filter"),

  // Configuration
  isActive: boolean("is_active").notNull().default(true),
  autoProcess: boolean("auto_process").notNull().default(false),

  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ============================================================================
// PHASE 5: FRAMEWORK INTEGRATION (ATLAS, OWASP LLM, NIST AI RMF)
// ============================================================================

// MITRE ATLAS - Adversarial Threat Landscape for AI Systems

export const atlasTactics = pgTable("atlas_tactics", {
  id: uuid("id").primaryKey().defaultRandom(),
  atlasId: text("atlas_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  shortName: text("short_name"),
  sortOrder: integer("sort_order"),
  stixId: text("stix_id").unique(),
  xMitreShortname: text("x_mitre_shortname"),
  metadata: json("metadata"),
  externalReferences: json("external_references").default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const atlasTechniques = pgTable("atlas_techniques", {
  id: uuid("id").primaryKey().defaultRandom(),
  atlasId: text("atlas_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  tacticId: uuid("tactic_id").references(() => atlasTactics.id, { onDelete: "set null" }),

  caseStudies: text("case_studies").array(),
  detectionMethods: text("detection_methods").array(),
  mitigationStrategies: text("mitigation_strategies").array(),

  isSubtechnique: boolean("is_subtechnique").default(false),
  parentTechniqueId: uuid("parent_technique_id").references((): any => atlasTechniques.id, { onDelete: "set null" }),
  platforms: text("platforms").array(),
  killChainPhases: text("kill_chain_phases").array(),

  stixId: text("stix_id").unique(),
  deprecated: boolean("deprecated").default(false),
  revoked: boolean("revoked").default(false),
  externalReferences: json("external_references").default([]),

  metadata: json("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const atlasCaseStudies = pgTable("atlas_case_studies", {
  id: uuid("id").primaryKey().defaultRandom(),
  techniqueId: uuid("technique_id").notNull().references(() => atlasTechniques.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  targetSystem: text("target_system"),
  impact: text("impact"),
  references: text("references").array(),
  metadata: json("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const atlasMitigations = pgTable("atlas_mitigations", {
  id: uuid("id").primaryKey().defaultRandom(),
  atlasId: text("atlas_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  stixId: text("stix_id").unique(),
  deprecated: boolean("deprecated").default(false),
  revoked: boolean("revoked").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  metadata: json("metadata").default({}),
  externalReferences: json("external_references").default([]),
});

export const atlasRelationships = pgTable("atlas_relationships", {
  id: uuid("id").primaryKey().defaultRandom(),
  stixId: text("stix_id").unique(),
  relationshipType: text("relationship_type").notNull(),
  sourceRef: text("source_ref").notNull(),
  targetRef: text("target_ref").notNull(),
  description: text("description"),
  created: timestamp("created"),
  modified: timestamp("modified"),
  createdAt: timestamp("created_at").defaultNow(),
  metadata: json("metadata").default({}),
});

export const atlasTechniqueTactics = pgTable("atlas_technique_tactics", {
  id: uuid("id").primaryKey().defaultRandom(),
  techniqueId: uuid("technique_id").notNull().references(() => atlasTechniques.id, { onDelete: "cascade" }),
  tacticId: uuid("tactic_id").notNull().references(() => atlasTactics.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow(),
});

export const operationAtlasMapping = pgTable("operation_atlas_mapping", {
  id: uuid("id").primaryKey().defaultRandom(),
  operationId: uuid("operation_id").notNull().references(() => operations.id, { onDelete: "cascade" }),
  techniqueId: uuid("technique_id").notNull().references(() => atlasTechniques.id, { onDelete: "cascade" }),
  tacticId: uuid("tactic_id").references(() => atlasTactics.id, { onDelete: "set null" }),
  status: text("status").default("planned"),
  coveragePercentage: integer("coverage_percentage").default(0),
  evidenceText: text("evidence_text"),
  notes: text("notes"),
  executedAt: timestamp("executed_at"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  metadata: json("metadata").default({}),
});

export const atlasFlows = pgTable("atlas_flows", {
  id: uuid("id").primaryKey().defaultRandom(),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  flowData: json("flow_data").notNull().default({ nodes: [], edges: [] }),
  isTemplate: boolean("is_template").default(false),
  isShared: boolean("is_shared").default(false),
  status: text("status").default("draft"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  createdBy: uuid("created_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  metadata: json("metadata").default({}),
});

// OWASP LLM Top 10

export const owaspLlmVulnerabilities = pgTable("owasp_llm_vulnerabilities", {
  id: uuid("id").primaryKey().defaultRandom(),
  owaspId: text("owasp_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  riskRating: text("risk_rating"),

  commonExamples: text("common_examples").array(),
  preventionStrategies: text("prevention_strategies").array(),
  exampleAttackScenarios: text("example_attack_scenarios").array(),

  references: text("references").array(),
  cweMappings: text("cwe_mappings").array(),

  metadata: json("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const owaspLlmAttackVectors = pgTable("owasp_llm_attack_vectors", {
  id: uuid("id").primaryKey().defaultRandom(),
  vulnerabilityId: uuid("vulnerability_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  attackComplexity: text("attack_complexity"),
  prerequisites: text("prerequisites").array(),
  payloadExamples: text("payload_examples").array(),
  metadata: json("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  foreignKey({ columns: [table.vulnerabilityId], foreignColumns: [owaspLlmVulnerabilities.id], name: "owasp_llm_attack_vec_vuln_id_fk" }).onDelete("cascade"),
]);

export const owaspLlmMitigations = pgTable("owasp_llm_mitigations", {
  id: uuid("id").primaryKey().defaultRandom(),
  vulnerabilityId: uuid("vulnerability_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  implementationGuidance: text("implementation_guidance"),
  effectiveness: text("effectiveness"),
  cost: text("cost"),
  metadata: json("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  foreignKey({ columns: [table.vulnerabilityId], foreignColumns: [owaspLlmVulnerabilities.id], name: "owasp_llm_mitigations_vuln_id_fk" }).onDelete("cascade"),
]);

// NIST AI RMF (AI Risk Management Framework)

export const nistAiFunctions = pgTable("nist_ai_functions", {
  id: uuid("id").primaryKey().defaultRandom(),
  functionId: text("function_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  sortOrder: integer("sort_order"),
  metadata: json("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const nistAiCategories = pgTable("nist_ai_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  categoryId: text("category_id").notNull().unique(),
  functionId: uuid("function_id").notNull().references(() => nistAiFunctions.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  sortOrder: integer("sort_order"),
  metadata: json("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const nistAiSubcategories = pgTable("nist_ai_subcategories", {
  id: uuid("id").primaryKey().defaultRandom(),
  subcategoryId: text("subcategory_id").notNull().unique(),
  categoryId: uuid("category_id").notNull().references(() => nistAiCategories.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  sortOrder: integer("sort_order"),

  implementationExamples: text("implementation_examples").array(),
  informativeReferences: text("informative_references").array(),

  metadata: json("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// CIS Controls v8

export const cisControls = pgTable("cis_controls", {
  id: uuid("id").primaryKey().defaultRandom(),
  controlId: text("control_id").notNull().unique(), // CIS.1 - CIS.18
  name: text("name").notNull(),
  description: text("description"),
  implementationGroup: integer("implementation_group"), // 1, 2, or 3
  assetType: text("asset_type"), // e.g. "Devices", "Data", "Users", "Network"
  securityFunction: text("security_function"), // e.g. "Identify", "Protect", "Detect", "Respond", "Recover"
  sortOrder: integer("sort_order"),
  metadata: json("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const cisSafeguards = pgTable("cis_safeguards", {
  id: uuid("id").primaryKey().defaultRandom(),
  safeguardId: text("safeguard_id").notNull().unique(), // e.g. "1.1", "1.2"
  controlId: uuid("control_id").notNull().references(() => cisControls.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  implementationGroup: integer("implementation_group"), // Minimum IG level: 1, 2, or 3
  assetType: text("asset_type"),
  securityFunction: text("security_function"),
  sortOrder: integer("sort_order"),
  metadata: json("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Cross-framework mapping

export const frameworkMappings = pgTable("framework_mappings", {
  id: uuid("id").primaryKey().defaultRandom(),

  sourceFramework: text("source_framework").notNull(),
  sourceId: text("source_id").notNull(),
  sourceTableId: uuid("source_table_id").notNull(),

  targetFramework: text("target_framework").notNull(),
  targetId: text("target_id").notNull(),
  targetTableId: uuid("target_table_id").notNull(),

  mappingType: text("mapping_type").notNull(),
  confidence: real("confidence").default(1.0),
  description: text("description"),

  metadata: json("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Operation coverage

export const operationFrameworkCoverage = pgTable("operation_framework_coverage", {
  id: uuid("id").primaryKey().defaultRandom(),
  operationId: uuid("operation_id").notNull().references(() => operations.id, { onDelete: "cascade" }),

  frameworkType: text("framework_type").notNull(),
  frameworkElementId: uuid("framework_element_id").notNull(),
  frameworkElementExternalId: text("framework_element_external_id").notNull(),

  coverageStatus: text("coverage_status").notNull(),
  testResults: json("test_results"),
  notes: text("notes"),

  linkedVulnerabilityId: uuid("linked_vulnerability_id"),
  linkedTargetId: uuid("linked_target_id").references(() => targets.id, { onDelete: "set null" }),

  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => [
  foreignKey({ columns: [table.linkedVulnerabilityId], foreignColumns: [vulnerabilities.id], name: "op_framework_cov_vuln_id_fk" }).onDelete("set null"),
]);

// ============================================================================
// Deployments (v2.9.1 Phase 9) — per-framework + bundle lifecycle
// Each `deployment` row represents one user-visible unit (a single C2
// framework, the chromium-shell, vLLM, etc.). The orchestrator transitions
// `current_state` toward `desired_state`, emitting one `deployment_events`
// row per state change. `deployment_dependencies` lets a "bundle" deployment
// (e.g. all-c2) reference its child deployments.
// ============================================================================

export const deploymentKindEnum = pgEnum("deployment_kind", [
  "c2_empire",
  "c2_sliver",
  "c2_c3",
  "c2_adaptix",
  "c2_loki",
  "kasm",
  "sysreptor",
  "docmost",
  "vllm",
  "chromium",
  "bundle",
  "custom",
]);

export const deploymentStateEnum = pgEnum("deployment_state", [
  "down",
  "starting",
  "up",
  "degraded",
  "stopping",
  "error",
  "unknown",
]);

export const deployments = pgTable("deployments", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  kind: deploymentKindEnum("kind").notNull(),
  // Optional compose profile that gates this deployment in docker-compose.yml.
  // Informational; the orchestrator uses dockerode to start/stop named
  // containers via the container manifest, not `docker compose` CLI.
  composeProfile: text("compose_profile"),
  desiredState: deploymentStateEnum("desired_state").notNull().default("down"),
  currentState: deploymentStateEnum("current_state").notNull().default("unknown"),
  lastTransitionAt: timestamp("last_transition_at"),
  // Free-form per-deployment knobs (e.g. listener ports, profile selection).
  params: json("params").default({}),
  // Last computed health summary keyed by container name.
  healthSummary: json("health_summary").default({}),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const deploymentEventTypeEnum = pgEnum("deployment_event_type", [
  "plan",
  "up",
  "down",
  "health_change",
  "error",
]);

export const deploymentEvents = pgTable("deployment_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  deploymentId: uuid("deployment_id").notNull().references(() => deployments.id, { onDelete: "cascade" }),
  eventType: deploymentEventTypeEnum("event_type").notNull(),
  payload: json("payload"),
  at: timestamp("at").notNull().defaultNow(),
}, (table) => [
  index("deployment_events_deployment_at_idx").on(table.deploymentId, table.at),
]);

export const deploymentDependencies = pgTable("deployment_dependencies", {
  parentId: uuid("parent_id").notNull().references(() => deployments.id, { onDelete: "cascade" }),
  childId: uuid("child_id").notNull().references(() => deployments.id, { onDelete: "cascade" }),
  ordinal: integer("ordinal").notNull().default(0),
}, (table) => [
  uniqueIndex("deployment_dependencies_pk").on(table.parentId, table.childId),
]);

// Framework bindings (v2.9.1 Phase 4) — link framework elements (OWASP LLM
// controls, NIST AI subcategories, CIS safeguards, ATLAS/ATT&CK techniques)
// to executable assets (tools, agents, workflows). Distinct from
// frameworkMappings (which links framework-to-framework) so the semantics
// don't overload one table.
export const frameworkBindingKindEnum = pgEnum("framework_binding_kind", [
  "tool",
  "agent",
  "workflow",
]);

export const frameworkBindingStrengthEnum = pgEnum("framework_binding_strength", [
  "primary",
  "supports",
  "validates",
]);

export const frameworkBindings = pgTable("framework_bindings", {
  id: uuid("id").primaryKey().defaultRandom(),
  // E.g. "owasp_llm" | "nist_ai" | "cis_v8" | "atlas" | "attck"
  frameworkType: text("framework_type").notNull(),
  // External canonical ID of the framework element (e.g. "LLM01", "GV.OC-01", "1.1")
  frameworkElementExternalId: text("framework_element_external_id").notNull(),
  // Discriminates target table: tool, agent, workflow.
  bindingKind: frameworkBindingKindEnum("binding_kind").notNull(),
  // FK by convention; not enforced because the target table varies. Resolved
  // at query time by the binding service.
  targetId: uuid("target_id").notNull(),
  strength: frameworkBindingStrengthEnum("strength").notNull().default("supports"),
  confidence: real("confidence").default(1.0),
  rationale: text("rationale"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("framework_bindings_unique_idx").on(
    table.frameworkType,
    table.frameworkElementExternalId,
    table.bindingKind,
    table.targetId,
  ),
]);

// ============================================================================
// BurpSuite Activation System (v2.3.6.0)
// ============================================================================

export const burpActivationStatusEnum = pgEnum("burp_activation_status", [
  "dormant", "activating", "active", "error",
]);

export const burpSetup = pgTable("burp_setup", {
  id: uuid("id").primaryKey().defaultRandom(),

  // JAR file state
  jarUploaded: boolean("jar_uploaded").notNull().default(false),
  jarFilename: text("jar_filename"),
  jarFileSize: integer("jar_file_size"),
  jarFileHash: text("jar_file_hash"),
  jarUploadedAt: timestamp("jar_uploaded_at"),
  jarUploadedBy: uuid("jar_uploaded_by").references(() => users.id),

  // License file state
  licenseUploaded: boolean("license_uploaded").notNull().default(false),
  licenseFilename: text("license_filename"),
  licenseType: text("license_type"), // 'pro' | 'enterprise'
  licenseExpiryDate: timestamp("license_expiry_date"),
  licenseUploadedAt: timestamp("license_uploaded_at"),
  licenseUploadedBy: uuid("license_uploaded_by").references(() => users.id),

  // Activation state
  activationStatus: burpActivationStatusEnum("activation_status").notNull().default("dormant"),
  activatedAt: timestamp("activated_at"),
  activatedBy: uuid("activated_by").references(() => users.id),
  deactivatedAt: timestamp("deactivated_at"),

  // MCP connection
  mcpServerUrl: text("mcp_server_url"),
  mcpHealthCheckPassed: boolean("mcp_health_check_passed").notNull().default(false),
  lastHealthCheck: timestamp("last_health_check"),

  // Error tracking
  errorMessage: text("error_message"),
  activationLog: json("activation_log").default([]),

  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ============================================================================
// Vulnerability Investigation System (v2.3.6.1)
// ============================================================================

export const investigationStatusEnum = pgEnum("investigation_status", [
  "pending", "investigating", "validated", "false_positive", "inconclusive",
]);

// ============================================================================
// V2.8.1 AGENT CHAT SYSTEM
// Enhancement: LLM Chatbot with persistent conversations per agent
// ============================================================================

export const conversationStatusEnum = pgEnum("conversation_status", [
  "active", "archived", "deleted",
]);

export const chatMessageRoleEnum = pgEnum("chat_message_role", [
  "user", "assistant", "system",
]);

// Agent conversations - tracks conversation sessions with agents
export const agentConversations = pgTable("agent_conversations", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id").references(() => agents.id, { onDelete: "set null" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),

  // Conversation metadata
  title: text("title"), // Auto-generated or user-set title
  agentRole: text("agent_role"), // e.g., "operations_manager", "burp_orchestrator"
  status: conversationStatusEnum("status").notNull().default("active"),

  // Summary for quick loading
  lastMessagePreview: text("last_message_preview"),
  messageCount: integer("message_count").notNull().default(0),
  totalTokensUsed: integer("total_tokens_used").notNull().default(0),

  // AI provider info
  lastProvider: text("last_provider"),
  lastModel: text("last_model"),

  // Timing
  lastMessageAt: timestamp("last_message_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Agent conversation messages - individual messages within conversations
export const agentConversationMessages = pgTable("agent_conversation_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversationId: uuid("conversation_id").notNull(),

  // Message content
  role: chatMessageRoleEnum("role").notNull(),
  content: text("content").notNull(),

  // AI metadata (for assistant messages)
  provider: text("provider"),
  model: text("model"),
  tokensUsed: integer("tokens_used"),
  promptTokens: integer("prompt_tokens"),
  completionTokens: integer("completion_tokens"),
  durationMs: integer("duration_ms"),

  // Context that was used for this response
  contextSummary: json("context_summary"),

  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  foreignKey({ columns: [table.conversationId], foreignColumns: [agentConversations.id], name: "agent_conv_msgs_conversation_id_fk" }).onDelete("cascade"),
]);

// ============================================================================
// v2.9.6 / v2.9.6.1 / v2.9.6.2 — JOINT INITIATIVE TABLES (Phase A0 scaffold)
// ============================================================================
// These tables are scheduled for activation across phases B3 (siemAlerts +
// agentSwarmGraphs), G (gmlPredictions — added in that phase), and H0/H
// (a2aAgentCards + a2aCapabilityMatrix). They are defined here in A0 so that
// parallel B-track work can reference one schema without inventing
// alternatives. Apply with `npm run db:push` when you start the consuming
// phase, not before.
//
// Retention: siemAlerts and agentSwarmGraphs accumulate at high volume.
// Default policy is 90-day TTL via a scheduled prune job (added in B3).
// Document the policy at the top of each consuming service.

// SIEM-style structured alert sink. Sources alerts from existing surfaces
// (axScanResults, vulnerabilities, rustNexusTelemetry anomalies). Idempotent
// on (source, sourceId). Feeds GML training labels (G).
export const siemAlerts = pgTable("siem_alerts", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Origin of the alert: e.g. "ax_scan_results", "vulnerabilities",
  // "rust_nexus_telemetry", or a future external SIEM connector name.
  source: text("source").notNull(),
  // Stable identifier within the source, used for idempotent ingestion.
  sourceId: text("source_id").notNull(),
  severity: severityEnum("severity").notNull(),
  // Optional attribution to nodes — at least one should be set.
  agentId: uuid("agent_id").references(() => agents.id, { onDelete: "set null" }),
  host: text("host"),
  service: text("service"),
  // Raw payload for debugging and re-ingestion.
  raw: json("raw").notNull(),
  // When the underlying event happened (per the source).
  occurredAt: timestamp("occurred_at").notNull(),
  // When we ingested it.
  ingestedAt: timestamp("ingested_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("siem_alerts_source_unique_idx").on(table.source, table.sourceId),
  index("siem_alerts_occurred_at_idx").on(table.occurredAt),
  index("siem_alerts_agent_idx").on(table.agentId),
]);

// Hourly graph snapshots of the agent swarm. Nodes = agents/hosts/services;
// edges = recent agent messages, MCP invocations, rust-nexus task results.
// One row per snapshot interval. Consumed by GML inference (G).
export const agentSwarmGraphs = pgTable("agent_swarm_graphs", {
  id: uuid("id").primaryKey().defaultRandom(),
  snapshotAt: timestamp("snapshot_at").notNull(),
  // Lets us evolve the JSON shape without breaking historical rows.
  schemaVersion: integer("schema_version").notNull().default(1),
  nodeCount: integer("node_count").notNull(),
  edgeCount: integer("edge_count").notNull(),
  // [{ id, type: 'agent'|'host'|'service', attrs }]
  nodes: json("nodes").notNull(),
  // [{ src, dst, kind, weight, attrs }]
  edges: json("edges").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => [
  uniqueIndex("agent_swarm_graphs_snapshot_unique_idx").on(table.snapshotAt),
  index("agent_swarm_graphs_created_at_idx").on(table.createdAt),
]);

// Ed25519-signed AgentCard storage. One row per A2A-enabled agent. Verified
// before being added to MatrixA2A's topology matrix (H).
export const a2aAgentCards = pgTable("a2a_agent_cards", {
  agentId: uuid("agent_id").primaryKey().references(() => agents.id, { onDelete: "cascade" }),
  // Canonical JSON encoding of the AgentCard (per A2A v0.3+ spec).
  card: json("card").notNull(),
  // 64-byte Ed25519 signature over the canonical encoding. Hex-encoded.
  signatureHex: text("signature_hex").notNull(),
  // Public key the signature must verify against. Hex-encoded.
  signerPubkeyHex: text("signer_pubkey_hex").notNull(),
  signedAt: timestamp("signed_at").notNull(),
  // Most recent successful verification — null until first verify call.
  lastVerifiedAt: timestamp("last_verified_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// A2A capability matrix C ∈ {agents × skills}. The hard gate for inter-agent
// skill invocation when FF_A2A_CAPABILITY_GATE=true (Phase H). Coexists with
// agentCapabilities (informational) during the H0 dual-write window — see
// ADR 011 and the dual-read fallback in agent-tool-connector.
export const a2aCapabilityMatrix = pgTable("a2a_capability_matrix", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id").notNull().references(() => agents.id, { onDelete: "cascade" }),
  skillId: text("skill_id").notNull(),
  granted: boolean("granted").notNull().default(false),
  // Operator user ID, the literal string "backfill" (during H0), or a
  // service identifier when granted by automation.
  grantedBy: text("granted_by").notNull(),
  grantedAt: timestamp("granted_at").notNull().defaultNow(),
  // Null = never expires. Set on time-bound grants.
  expiresAt: timestamp("expires_at"),
  // Free-text justification for audit.
  reason: text("reason"),
}, (table) => [
  uniqueIndex("a2a_caps_agent_skill_unique_idx").on(table.agentId, table.skillId),
  index("a2a_caps_skill_idx").on(table.skillId),
]);

export const personaProfiles = pgTable("persona_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentType: text("agent_type").notNull().unique(),
  displayName: text("display_name").notNull(),
  methodology: text("methodology").notNull(),
  expertiseDomains: json("expertise_domains").$type<string[]>().default([]),
  behavioralConstraints: json("behavioral_constraints").$type<Record<string, unknown>>().default({}),
  performanceHistory: json("performance_history").$type<Record<string, unknown>>().default({}),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const reasoningTraces = pgTable("reasoning_traces", {
  id: uuid("id").primaryKey().defaultRandom(),
  workflowId: uuid("workflow_id").references(() => agentWorkflows.id, { onDelete: "cascade" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "set null" }),
  agentId: uuid("agent_id").references(() => agents.id, { onDelete: "set null" }),
  agentName: text("agent_name"),
  iteration: integer("iteration").notNull(),
  action: text("action").notNull(),
  tool: text("tool"),
  confidence: real("confidence").notNull(),
  outcome: text("outcome"),
  durationMs: integer("duration_ms"),
  hypothesis: text("hypothesis"),
  findingsCount: integer("findings_count").default(0),
  metadata: json("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const sessionSummaries = pgTable("session_summaries", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversationId: uuid("conversation_id").references(() => agentConversations.id, { onDelete: "cascade" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "set null" }),
  agentType: text("agent_type").notNull(),
  targetType: text("target_type"),
  summary: text("summary").notNull(),
  toolsUsed: json("tools_used").$type<string[]>().default([]),
  findingsCount: integer("findings_count").default(0),
  outcome: text("outcome").notNull(),
  lessonsLearned: json("lessons_learned").$type<string[]>().default([]),
  searchVector: text("search_vector"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const skillUsageLog = pgTable("skill_usage_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  skillPath: text("skill_path").notNull(),
  agentId: uuid("agent_id").references(() => agents.id, { onDelete: "set null" }),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "set null" }),
  outcome: text("outcome").notNull(),
  iterationsUsed: integer("iterations_used"),
  findingsProduced: integer("findings_produced").default(0),
  feedbackText: text("feedback_text"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// v3.10 WS4 — HITL approval audit trail for ferry skill execution
export const ferryApprovalAuditEnum = pgEnum("ferry_approval_decision", ["approved", "denied"]);

export const ferryApprovalAudit = pgTable("ferry_approval_audit", {
  id: uuid("id").primaryKey().defaultRandom(),
  skillPath: text("skill_path").notNull(),
  toolName: text("tool_name").notNull(),
  targetDescription: text("target_description"),
  operationId: uuid("operation_id").references(() => operations.id, { onDelete: "set null" }),
  requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
  approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
  decision: ferryApprovalAuditEnum("decision").notNull(),
  reason: text("reason"),
  ferryTaskId: text("ferry_task_id"),
  requestedAt: timestamp("requested_at").notNull().defaultNow(),
  decidedAt: timestamp("decided_at"),
});

