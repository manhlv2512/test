import { z } from "zod";

export class ConfigError extends Error {}

export interface CicConfig {
  baseUrl: string;
  loginPath: string;
  queryPath: string;
  downloadPath: string;
  username: string;
  password: string;
  tokenJsonPath: string;
  tokenExpiresInJsonPath: string | undefined;
  tokenTtlSeconds: number;
  sourceAppId: string;
  userCreate: string;
  userApproval: string;
  checkInHouse: number;
  msdnQdtlGpdt: string;
  mucDich: number;
  maxEffectiveDays: number;
  queryChannel: string;
  downloadUserAction: string;
  transIdPrefix: string;
  loginTimeoutMs: number;
  queryTimeoutMs: number;
  downloadTimeoutMs: number;
  batchMaxRequests: number;
  batchConcurrency: number;
}

export interface Config {
  nodeEnv: "development" | "test" | "production";
  host: string;
  port: number;
  trustProxy: boolean | number;
  logLevel: "debug" | "info" | "warn" | "error";
  jsonBodyLimit: string;
  shutdownTimeoutMs: number;
  rateLimit: { windowMs: number; max: number };
  inbound: { apiKey: string; apiSecret: string };
  cic: CicConfig;
}

/** Variables that may legitimately be set to an empty string. */
const ALLOW_EMPTY = new Set(["CIC_MSDN_QDTL_GPDT", "CIC_TRANS_ID_PREFIX"]);

const int = (min: number, max: number, def: number) =>
  z.coerce.number().int().min(min).max(max).default(def);

const required = z.string().min(1);
const urlPath = z.string().regex(/^\/[^\s?#]*$/, "must start with / and contain no query");
const jsonPath = z.string().regex(/^[A-Za-z0-9_$-]+(\.[A-Za-z0-9_$-]+)*$/, "invalid JSON path");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().min(1).default("0.0.0.0"),
  PORT: int(1, 65535, 3000),
  TRUST_PROXY: z.string().default("false"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  JSON_BODY_LIMIT: z.string().regex(/^\d+(b|kb|mb)$/i).default("256kb"),
  SHUTDOWN_TIMEOUT_MS: int(1000, 120000, 10000),
  RATE_LIMIT_WINDOW_MS: int(1000, 3600000, 60000),
  RATE_LIMIT_MAX: int(1, 100000, 60),

  INBOUND_API_KEY: required,
  INBOUND_API_SECRET: required,

  // Login
  CIC_BASE_URL: z.string().url(),
  CIC_LOGIN_PATH: urlPath.default("/csi/authentication/v1/GetToken"),
  CIC_USERNAME: required,
  CIC_PASSWORD: required,
  CIC_TOKEN_JSON_PATH: jsonPath,
  CIC_TOKEN_EXPIRES_IN_JSON_PATH: jsonPath.optional(),
  CIC_TOKEN_TTL_SECONDS: int(60, 86400, 300),
  CIC_LOGIN_TIMEOUT_MS: int(100, 600000, 10000),

  // Shared by query and download
  CIC_SOURCE_APP_ID: required,

  // Realtime query
  CIC_QUERY_PATH: urlPath.default("/csi/cic-gw/v1/get-sr-realtime"),
  CIC_TRANS_ID_PREFIX: z.string().regex(/^[A-Za-z0-9_-]{0,40}$/).default(""),
  CIC_USER_CREATE: required,
  CIC_USER_APPROVAL: required,
  CIC_CHECK_IN_HOUSE: int(0, 1, 0),
  CIC_MSDN_QDTL_GPDT: z.string().max(100).default(""),
  CIC_MUC_DICH: int(1, 2147483647, 1),
  CIC_MAX_EFFECTIVE_DAYS: int(1, 365, 30),
  CIC_QUERY_TIMEOUT_MS: int(100, 600000, 30000),
  // Batch query: max CIC calls per batch request, and how many run at the same time
  CIC_BATCH_MAX_REQUESTS: int(2, 500, 40),
  CIC_BATCH_CONCURRENCY: int(1, 50, 5),

  // Download
  CIC_DOWNLOAD_PATH: urlPath.default("/csi/cic-gw/v1/download-file"),
  CIC_QUERY_CHANNEL: required.default("CIC_RT"),
  CIC_DOWNLOAD_USER_ACTION: z.string().min(1).max(20).default("1"),
  CIC_DOWNLOAD_TIMEOUT_MS: int(100, 1800000, 120000),
});

function parseTrustProxy(value: string): boolean | number {
  const v = value.trim().toLowerCase();
  if (v === "true") return true;
  if (v === "false" || v === "") return false;
  if (/^\d+$/.test(v)) return Number(v);
  throw new ConfigError("Invalid configuration: TRUST_PROXY must be true, false or a hop count");
}

/** Parse and validate environment variables. Error messages name variables, never values. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) continue;
    if (value === "" && !ALLOW_EMPTY.has(key)) continue;
    cleaned[key] = value;
  }

  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((i) => i.path.join(".") || "(env)"))];
    throw new ConfigError(`Invalid configuration: ${names.join(", ")}`);
  }
  const e = parsed.data;

  const base = new URL(e.CIC_BASE_URL);
  if (base.protocol !== "https:" && e.NODE_ENV !== "test") {
    throw new ConfigError("Invalid configuration: CIC_BASE_URL must use https");
  }
  if (base.username || base.password) {
    throw new ConfigError("Invalid configuration: CIC_BASE_URL must not contain credentials");
  }
  const baseUrl = e.CIC_BASE_URL.replace(/\/+$/, "");

  return Object.freeze({
    nodeEnv: e.NODE_ENV,
    host: e.HOST,
    port: e.PORT,
    trustProxy: parseTrustProxy(e.TRUST_PROXY),
    logLevel: e.LOG_LEVEL,
    jsonBodyLimit: e.JSON_BODY_LIMIT,
    shutdownTimeoutMs: e.SHUTDOWN_TIMEOUT_MS,
    rateLimit: { windowMs: e.RATE_LIMIT_WINDOW_MS, max: e.RATE_LIMIT_MAX },
    inbound: { apiKey: e.INBOUND_API_KEY, apiSecret: e.INBOUND_API_SECRET },
    cic: {
      baseUrl,
      loginPath: e.CIC_LOGIN_PATH,
      queryPath: e.CIC_QUERY_PATH,
      downloadPath: e.CIC_DOWNLOAD_PATH,
      username: e.CIC_USERNAME,
      password: e.CIC_PASSWORD,
      tokenJsonPath: e.CIC_TOKEN_JSON_PATH,
      tokenExpiresInJsonPath: e.CIC_TOKEN_EXPIRES_IN_JSON_PATH,
      tokenTtlSeconds: e.CIC_TOKEN_TTL_SECONDS,
      sourceAppId: e.CIC_SOURCE_APP_ID,
      userCreate: e.CIC_USER_CREATE,
      userApproval: e.CIC_USER_APPROVAL,
      checkInHouse: e.CIC_CHECK_IN_HOUSE,
      msdnQdtlGpdt: e.CIC_MSDN_QDTL_GPDT,
      mucDich: e.CIC_MUC_DICH,
      maxEffectiveDays: e.CIC_MAX_EFFECTIVE_DAYS,
      queryChannel: e.CIC_QUERY_CHANNEL,
      downloadUserAction: e.CIC_DOWNLOAD_USER_ACTION,
      transIdPrefix: e.CIC_TRANS_ID_PREFIX,
      loginTimeoutMs: e.CIC_LOGIN_TIMEOUT_MS,
      queryTimeoutMs: e.CIC_QUERY_TIMEOUT_MS,
      downloadTimeoutMs: e.CIC_DOWNLOAD_TIMEOUT_MS,
      batchMaxRequests: e.CIC_BATCH_MAX_REQUESTS,
      batchConcurrency: e.CIC_BATCH_CONCURRENCY,
    },
  });
}
