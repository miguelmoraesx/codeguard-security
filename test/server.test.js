import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { createCodeGuardServer } from '../src/server.js';

let app;
let baseUrl;

before(async () => {
  app = createCodeGuardServer({ port: 0, workerCount: 2, rateLimitMax: 1_000, logLevel: 'silent' });
  await new Promise((resolve, reject) => app.server.once('error', reject).listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${app.server.address().port}`;
});

after(async () => app.close());

test('expõe health check e estado do pool', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, 'ok');
  assert.equal(body.pool.workers, 2);
});

test('aplica headers defensivos e request id', async () => {
  const response = await fetch(baseUrl);
  assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.match(response.headers.get('x-request-id'), /^[0-9a-f-]{36}$/);
});

test('serve a landing 3.0 e os novos assets com a CSP preservada', async () => {
  const home = await fetch(baseUrl);
  const document = await home.text();
  assert.match(document, /id="productTitle"/);
  assert.match(document, /id="tryDemo"/);
  for (const [path, contentType] of [
    ['/workspace.css', 'text/css'],
    ['/landing.css', 'text/css'],
    ['/landing.js', 'text/javascript'],
    ['/guard-core.webp', 'image/webp']
  ]) {
    const asset = await fetch(baseUrl + path, { method: 'HEAD' });
    assert.equal(asset.status, 200);
    assert.ok(asset.headers.get('content-type').startsWith(contentType));
    assert.equal(asset.headers.get('content-security-policy'), home.headers.get('content-security-policy'));
  }
  assert.doesNotMatch(home.headers.get('content-security-policy'), /unsafe-inline|unsafe-eval/);
});

test('não serve arquivos do projeto fora da allowlist', async () => {
  const response = await fetch(`${baseUrl}/package.json`);
  assert.equal(response.status, 404);
  assert.doesNotMatch(await response.text(), /codeguard-academico/);
});

test('rejeita origem externa e encaminhamento não concede acesso', async () => {
  const response = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'https://example.invalid' } });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
  const host = await new Promise((resolve, reject) => {
    const req = request(new URL('/api/health', baseUrl), { headers: { host: 'example.invalid' } }, res => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject).end();
  });
  assert.equal(host, 403);
});

test('rejeita tipo de conteúdo e linguagem inválidos', async () => {
  const wrongType = await fetch(`${baseUrl}/api/analyze`, { method: 'POST', body: '{}' });
  assert.equal(wrongType.status, 415);
  const wrongLanguage = await fetch(`${baseUrl}/api/analyze`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'x', language: 'ruby' }) });
  assert.equal(wrongLanguage.status, 400);
});

test('analisa em worker sem expor o segredo', async () => {
  const response = await fetch(`${baseUrl}/api/analyze`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'const api_key = "secret-value-123";', filename: 'app.js' }) });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.findings[0].ruleId, 'CG001');
  assert.doesNotMatch(JSON.stringify(body), /secret-value-123/);
});

test('responde HEAD sem corpo', async () => {
  const response = await fetch(baseUrl, { method: 'HEAD' });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '');
});

const api = body => fetch(`${baseUrl}/api/analyze`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body
});

test('valida JSON, UTF-8, extensão, nome e conteúdo textual', async () => {
  const cases = [
    '{', 'null', '[]', JSON.stringify({ code: '   ' }),
    JSON.stringify({ code: 'x\u0000y' }),
    JSON.stringify({ code: 'x', filename: '../app.js' }),
    JSON.stringify({ code: 'x', filename: 'app.zip' }),
    Buffer.from([123, 34, 120, 34, 58, 34, 255, 34, 125])
  ];
  for (const body of cases) assert.equal((await api(body)).status, 400);
});

test('rejeita corpo acima do limite com e sem Content-Length', async () => {
  const body = JSON.stringify({ code: 'a'.repeat(530_000) });
  assert.equal((await api(body)).status, 413);
  const status = await new Promise((resolve, reject) => {
    const req = request(new URL('/api/analyze', baseUrl), {
      method: 'POST', headers: { 'content-type': 'application/json' }
    }, response => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
    });
    req.on('error', reject);
    req.write(body.slice(0, 300_000));
    req.end(body.slice(300_000));
  });
  assert.equal(status, 413);
});

test('contratos de métodos, resposta 404 navegável e prontidão', async () => {
  const wrongMethod = await fetch(`${baseUrl}/api/analyze`);
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'POST');
  const unknown = await fetch(`${baseUrl}/pagina-inexistente`, { headers: { accept: 'text/html' } });
  assert.equal(unknown.status, 404);
  assert.match(await unknown.text(), /href="\/"|Voltar ao CodeGuard/);
  const ready = await fetch(`${baseUrl}/api/ready`);
  assert.equal(ready.status, 200);
  assert.equal((await ready.json()).status, 'ready');
});

test('métricas observam análises sem incluir nomes nem código', async () => {
  const result = await api(JSON.stringify({ code: 'const marcadorPrivado = 1;', filename: 'nomeInterno.js' }));
  assert.equal(result.status, 200);
  assert.match(result.headers.get('server-timing'), /analysis;dur=[\d.]+, scan;dur=[\d.]+/);
  assert.ok((await result.json()).meta.durationMs >= 0);
  const metrics = await (await fetch(`${baseUrl}/api/metrics`)).json();
  assert.ok(metrics.analyses > 0 && metrics.completed > 0);
  assert.doesNotMatch(JSON.stringify(metrics), /marcadorPrivado|nomeInterno/);
});

test('aplica rate limiting com Retry-After', async () => {
  const limited = createCodeGuardServer({ port: 0, workerCount: 1, rateLimitMax: 2, rateLimitWindowMs: 10_000, logLevel: 'silent' });
  await new Promise((resolve, reject) => limited.server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${limited.server.address().port}`;
  const scan = () => fetch(`${url}/api/analyze`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"code":"const n = 1;"}'
  });
  try {
    assert.equal((await scan()).status, 200);
    assert.equal((await scan()).status, 200);
    const blocked = await scan();
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
    assert.equal((await fetch(`${url}/api/health`)).status, 200);
  } finally {
    await limited.close();
  }
});

test('configuração não aceita bind público', () => {
  assert.throws(() => createCodeGuardServer({ host: '0.0.0.0' }), /loopback/);
});

test('rejeita destinos HTTP malformados sem interpretar outro host', async () => {
  for (const path of ['//example.invalid/api/health', '/bad\\path']) {
    const status = await new Promise((resolve, reject) => {
      const req = request(baseUrl, { path }, res => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      req.on('error', reject).end();
    });
    assert.equal(status, 400);
  }
});

test('desconexão durante o upload registra cancelamento e preserva disponibilidade', async () => {
  const previous = await (await fetch(`${baseUrl}/api/metrics`)).json();
  const req = request(`${baseUrl}/api/analyze`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'content-length': 1000 }
  });
  req.on('error', () => {});
  try {
    req.write('{"code":"');
    let received = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      const metrics = await (await fetch(`${baseUrl}/api/metrics`)).json();
      if (metrics.requests - metrics.completed > 1) { received = true; break; }
      await delay(10);
    }
    assert.ok(received, 'O servidor deve ter recebido o upload incompleto.');
    req.destroy();
    let cancelled = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      const metrics = await (await fetch(`${baseUrl}/api/metrics`)).json();
      if (metrics.cancelled > previous.cancelled) { cancelled = true; break; }
      await delay(10);
    }
    assert.ok(cancelled);
    assert.equal((await api('{"code":"const n = 1;"}')).status, 200);
  } finally {
    req.destroy();
  }
});

test('pool encerrado retorna indisponibilidade com orientação para nova tentativa', async () => {
  const local = createCodeGuardServer({ port: 0, workerCount: 1, logLevel: 'silent' });
  try {
    await new Promise(resolve => local.server.listen(0, '127.0.0.1', resolve));
    await local.pool.close();
    const url = `http://127.0.0.1:${local.server.address().port}`;
    assert.equal((await fetch(`${url}/api/ready`)).status, 503);
    const response = await fetch(`${url}/api/analyze`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"code":"x"}'
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('retry-after'), '1');
  } finally {
    await local.close();
  }
});
