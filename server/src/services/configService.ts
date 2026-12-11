import path from 'node:path';
import dotenv from 'dotenv';

// Load backend-only .env if present (never from mobile client)
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const DEFAULT_FREE_TIER_MODEL = 'gemini-3.8-flash';

// Explicitly allow only Free-Tier eligible Flash models to avoid accidental paid upgrades.
const ALLOWED_FREE_TIER_FLASH_MODELS = new Set([
  'gemini-3.8-flash',
  'gemini-3.8-flash-lite',
  'gemini-3.8-flash-preview',
  'gemini-3.5-flash-lite',
  'gemini-3-flash',
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
]);

const PLACEHOLDER_KEY_PATTERNS = [
  /^your[_-]/i,
  /^paste[_-]/i,
  /^replace[_-]/i,
  /^changeme$/i,
  /^<.*>$/,
  /^none$/i,
  /^null$/i,
];

export function normalizeEnvSecret(value: string | undefined): string {
  const trimmed = (value || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function isUsableGeminiApiKey(key: string): boolean {
  const normalized = normalizeEnvSecret(key);
  if (!normalized || normalized.length < 10) {
    return false;
  }
  return !PLACEHOLDER_KEY_PATTERNS.some((pattern) => pattern.test(normalized));
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export interface ServerConfig {
  port: number;
  geminiApiKey: string;
  geminiModel: string;
  appAccessToken: string;
  allowLocalDevNoAuth: boolean;
  maxPdfSizeBytes: number;
  maxPagesPerAnalysis: number;
  maxPdfsPerRequest: number;
  userDailyQuota: number;
  globalDailyQuota: number;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  corsOrigins: string[];
  cacheDir: string;
}

export function loadServerConfig(
  env: Record<string, string | undefined> = process.env
): ServerConfig {
  const requestedModel = (env.GEMINI_MODEL || DEFAULT_FREE_TIER_MODEL).trim();
  const allowed = isConfiguredModelAllowed(requestedModel);
  const geminiModel = allowed ? requestedModel : DEFAULT_FREE_TIER_MODEL;

  const maxPdfMb = parsePositiveInt(env.MAX_PDF_SIZE_MB, 20);
  const corsRaw = (env.CORS_ORIGINS || '').trim();
  const resolvedApiKey = normalizeEnvSecret(
    env.GEMINI_API_KEY || env.GOOGLE_API_KEY
  );

  return {
    port: parsePositiveInt(env.PORT, 8787),
    geminiApiKey: resolvedApiKey,
    geminiModel,
    appAccessToken: normalizeEnvSecret(env.APP_ACCESS_TOKEN),
    allowLocalDevNoAuth: env.ALLOW_LOCAL_DEV_NO_AUTH === 'true',
    maxPdfSizeBytes: maxPdfMb * 1024 * 1024,
    maxPagesPerAnalysis: parsePositiveInt(env.MAX_PAGES_PER_ANALYSIS, 35),
    maxPdfsPerRequest: parsePositiveInt(env.MAX_PDFS_PER_REQUEST, 8),
    userDailyQuota: parsePositiveInt(env.USER_DAILY_QUOTA, 12),
    globalDailyQuota: parsePositiveInt(env.GLOBAL_DAILY_QUOTA, 60),
    rateLimitWindowMs: parsePositiveInt(env.RATE_LIMIT_WINDOW_MS, 60_000),
    rateLimitMaxRequests: parsePositiveInt(env.RATE_LIMIT_MAX_REQUESTS, 6),
    corsOrigins: corsRaw
      ? corsRaw.split(',').map((item) => item.trim()).filter(Boolean)
      : [],
    cacheDir: path.resolve(process.cwd(), '.cache'),
  };
}

export function isConfiguredModelAllowed(modelName: string): boolean {
  const normalized = modelName.trim().replace(/^models\//i, '');
  if (!normalized || /\bpro\b/i.test(normalized) || /ultra/i.test(normalized)) {
    return false;
  }
  if (ALLOWED_FREE_TIER_FLASH_MODELS.has(normalized)) {
    return true;
  }
  return /^gemini-[0-9]+(?:\.[0-9]+)?-flash(?:-[a-z0-9-]+)?$/i.test(normalized);
}

/**
 * Redact any secret tokens or Google API keys from error messages or logs.
 */
export function sanitizeSecretFromText(
  text: string,
  secrets: string[] = []
): string {
  let clean = text.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_GEMINI_KEY]');
  for (const secret of secrets) {
    if (secret && secret.length >= 6) {
      clean = clean.split(secret).join('[REDACTED_SECRET]');
    }
  }
  return clean;
}
