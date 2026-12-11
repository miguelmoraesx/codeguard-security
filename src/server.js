import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { publicRules } from './analyzer.js';
import { loadConfig } from './config.js';
import { httpError, isLocalRequest, isSameOrigin, readAnalysis } from './http-input.js';
import { AnalysisPool } from './worker-pool.js';

const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const html = 'text/html; charset=utf-8';
const assets = new Map([
  ['/', ['index.html', html]],
  ['/index.html', ['index.html', html]],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/landing.js', ['landing.js', 'text/javascript; charset=utf-8']],
  ['/session-state.js', ['session-state.js', 'text/javascript; charset=utf-8']],
  ['/landing.css', ['landing.css', 'text/css; charset=utf-8']],
  ['/workspace.css', ['workspace.css', 'text/css; charset=utf-8']],
  ['/guard-core.webp', ['guard-core.webp', 'image/webp']]
]);
const staticRoot = new URL('../public/', import.meta.url);
const apiMethods = new Map([
  ['/api/health', 'GET, HEAD'],
  ['/api/ready', 'GET, HEAD'],
  ['/api/rules', 'GET, HEAD'],
  ['/api/metrics', 'GET, HEAD'],
  ['/api/analyze', 'POST']
]);
const defensiveHeaders = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cache-Control': 'no-store'
};

function send(res, status, body, type, method, requestId, extra = {}) {
  res.writeHead(status, {
    ...defensiveHeaders, 'Content-Type': type, 'X-Request-Id': requestId,
    'Content-Length': Buffer.byteLength(body), ...extra
  });
  res.end(method === 'HEAD' ? undefined : body);
}

function createRateLimiter(addressLimit, windowMs) {
  const entries = new Map();
  return address => {
    const now = Date.now();
    let entry = entries.get(address);
    if (!entry || entry.until <= now) {
      if (entries.size >= 16 && !entry) entries.delete(entries.keys().next().value);
      entry = { count: 0, until: now + windowMs };
      entries.set(address, entry);
    }
    entry.count++;
    const retry = Math.max(1, Math.ceil((entry.until - now) / 1000));
    return {
      allowed: entry.count <= addressLimit, retry,
      headers: {
        'RateLimit-Limit': String(addressLimit),
        'RateLimit-Remaining': String(Math.max(0, addressLimit - entry.count)),
        'RateLimit-Reset': String(retry)
      }
    };
  };
}

function writeLog(level, event, fields = {}) {
  const target = level === 'error' ? process.stderr : process.stdout;
  target.write(JSON.stringify({ timestamp: new Date().toISOString(), level, event, ...fields }) + '\n');
}

const round = value => Number(value.toFixed(3));

export function createCodeGuardServer(overrides = {}) {
  const config = loadConfig(overrides);
  const staticContent = new Map([...assets].map(([route, [file, type]]) => [
    route, { type, body: readFileSync(new URL(file, staticRoot)) }
  ]));
  const pool = new AnalysisPool({ size: config.workerCount, queueLimit: config.queueLimit, timeoutMs: config.analysisTimeoutMs });
  const rateLimit = createRateLimiter(config.rateLimitMax, config.rateLimitWindowMs);
  const startedAt = Date.now();
  const metrics = { requests: 0, completed: 0, analyses: 0, errors: 0, rejected: 0, cancelled: 0, durationMs: 0, scanDurationMs: 0 };

  const server = createServer({
    maxHeaderSize: 8192, requestTimeout: 15_000, headersTimeout: 10_000,
    keepAliveTimeout: 5_000, connectionsCheckingInterval: 1000
  }, async (req, res) => {
    const began = performance.now();
    const requestId = randomUUID();
    const abort = new AbortController();
    let route = 'unknown';
    let limits = {};
    const respond = (status, data, headers) => send(res, status, JSON.stringify(data), 'application/json; charset=utf-8', req.method, requestId, headers);
    metrics.requests++;
    res.once('close', () => {
      if (!res.writableFinished) {
        metrics.cancelled++;
        abort.abort();
      }
    });
    res.once('finish', () => {
      const durationMs = performance.now() - began;
      metrics.completed++;
      metrics.durationMs += durationMs;
      if (res.statusCode >= 400) metrics.errors++;
      if (res.statusCode === 429 || res.statusCode === 503) metrics.rejected++;
      if (config.logLevel !== 'silent' && (config.logLevel === 'debug' || res.statusCode >= 500)) {
        writeLog(res.statusCode >= 500 ? 'error' : 'info', 'http_request', { requestId, route, status: res.statusCode, durationMs: round(durationMs) });
      }
    });

    try {
      if (!isLocalRequest(req) || !isSameOrigin(req)) throw httpError(403, 'Origem não autorizada.');
      const target = req.url || '/';
      if (!target.startsWith('/') || target.startsWith('//') || target.includes('\\')) {
        throw httpError(400, 'Destino de requisição inválido.');
      }
      const path = target.split('?')[0];
      const asset = staticContent.get(path);
      const allowed = apiMethods.get(path) ?? (asset ? 'GET, HEAD' : undefined);
      if (!allowed) {
        if (!path.startsWith('/api/') && req.headers.accept?.includes('text/html')) {
          return send(res, 404, '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Página não encontrada | CodeGuard</title><main><h1>Página não encontrada</h1><a href="/">Voltar ao CodeGuard</a></main></html>', html, req.method, requestId);
        }
        throw httpError(404, 'Recurso não encontrado.');
      }
      route = asset ? 'static' : path;
      if (!allowed.split(', ').includes(req.method)) {
        return respond(405, { error: 'Método não permitido.', requestId }, { Allow: allowed });
      }
      if (asset) return send(res, 200, asset.body, asset.type, req.method, requestId);

      const uptimeSeconds = Math.floor((Date.now() - startedAt) / 1000);
      if (path === '/api/health') return respond(200, { status: 'ok', version, uptimeSeconds, pool: pool.stats() });
      if (path === '/api/ready') {
        const ready = pool.stats().ready > 0;
        return respond(ready ? 200 : 503, { status: ready ? 'ready' : 'starting' });
      }
      if (path === '/api/rules') return respond(200, { rules: publicRules, limits: { bodyBytes: config.maxBodyBytes, codeCharacters: config.maxCodeCharacters } });
      if (path === '/api/metrics') {
        const { completed, durationMs, analyses, scanDurationMs } = metrics;
        return respond(200, {
          uptimeSeconds, ...metrics,
          averageDurationMs: completed ? round(durationMs / completed) : 0,
          averageScanMs: analyses ? round(scanDurationMs / analyses) : 0,
          pool: pool.stats()
        });
      }

      const limit = rateLimit(req.socket.remoteAddress);
      limits = limit.headers;
      if (!limit.allowed) {
        return respond(429, { error: 'Limite de requisições excedido.', requestId }, {
          ...limits, 'Retry-After': String(limit.retry), Connection: 'close'
        });
      }
      const input = await readAnalysis(req, config);
      const result = await pool.analyze(input, { signal: abort.signal });
      if (res.destroyed) return;
      metrics.analyses++;
      metrics.scanDurationMs += result.meta.durationMs;
      return respond(200, result, {
        ...limits,
        'Server-Timing': `analysis;dur=${round(performance.now() - began)}, scan;dur=${result.meta.durationMs}`
      });
    } catch (error) {
      if (res.destroyed || abort.signal.aborted) return;
      const status = Number.isInteger(error.status) ? error.status : 500;
      const message = status === 500 ? 'Erro interno durante a análise.' : error.message;
      const early = !req.complete ? { Connection: 'close' } : {};
      if (status === 503) early['Retry-After'] = '1';
      return respond(status, { error: message, requestId }, { ...limits, ...early });
    }
  });
  server.maxConnections = 128;

  async function close() {
    const serverClosed = new Promise(resolve => server.close(resolve));
    server.closeIdleConnections();
    await Promise.all([serverClosed, pool.close()]);
  }

  return { server, pool, config, close };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = createCodeGuardServer();
  app.server.listen(app.config.port, app.config.host, () => {
    writeLog('info', 'server_started', { host: app.config.host, port: app.server.address().port, workers: app.config.workerCount });
  });
  async function shutdown(signal) {
    writeLog('info', 'server_stopping', { signal });
    const force = setTimeout(() => app.server.closeAllConnections(), 5000).unref();
    await app.close();
    clearTimeout(force);
  }
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}
