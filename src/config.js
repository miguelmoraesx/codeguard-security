import { availableParallelism } from 'node:os';

function boundedInteger(value, fallback, minimum, maximum) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, parsed)) : fallback;
}

export function loadConfig(overrides = {}) {
  const requestedHost = overrides.host ?? process.env.HOST ?? '127.0.0.1';
  const host = requestedHost === 'localhost' ? '127.0.0.1' : requestedHost;
  if (!['127.0.0.1', '::1'].includes(host)) {
    throw new Error('HOST deve ser um endereço de loopback.');
  }
  return Object.freeze({
    host,
    port: boundedInteger(overrides.port ?? process.env.PORT, 3000, 0, 65_535),
    maxBodyBytes: boundedInteger(overrides.maxBodyBytes ?? process.env.MAX_BODY_BYTES, 512 * 1024, 1_024, 2 * 1024 * 1024),
    maxCodeCharacters: boundedInteger(overrides.maxCodeCharacters ?? process.env.MAX_CODE_CHARACTERS, 500_000, 1_000, 1_500_000),
    rateLimitMax: boundedInteger(overrides.rateLimitMax ?? process.env.RATE_LIMIT_MAX, 120, 1, 100_000),
    rateLimitWindowMs: boundedInteger(overrides.rateLimitWindowMs ?? process.env.RATE_LIMIT_WINDOW_MS, 60_000, 1_000, 3_600_000),
    workerCount: boundedInteger(overrides.workerCount ?? process.env.WORKERS, Math.max(1, Math.min(4, availableParallelism() - 1)), 1, 8),
    queueLimit: boundedInteger(overrides.queueLimit ?? process.env.QUEUE_LIMIT, 64, 1, 128),
    analysisTimeoutMs: boundedInteger(overrides.analysisTimeoutMs ?? process.env.ANALYSIS_TIMEOUT_MS, 5_000, 250, 30_000),
    logLevel: overrides.logLevel ?? process.env.LOG_LEVEL ?? 'info'
  });
}
