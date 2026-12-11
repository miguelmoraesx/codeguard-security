import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { AnalysisPool } from '../src/worker-pool.js';

const workerUrl = new URL('./fixtures/scheduled-worker.js', import.meta.url);

async function waitUntilReady(pool) {
  for (let index = 0; index < 300; index++) {
    if (pool.stats().ready > 0) return;
    await delay(10);
  }
  assert.fail('O worker de teste não ficou pronto.');
}

test('a fila tem limite e remover uma análise cancelada libera a vaga', async () => {
  const pool = new AnalysisPool({ size: 1, queueLimit: 1, timeoutMs: 2000, workerUrl });
  try {
    await waitUntilReady(pool);
    const active = pool.analyze({ delay: 100 });
    const abort = new AbortController();
    const waiting = pool.analyze({ delay: 0 }, { signal: abort.signal });
    const cancelled = assert.rejects(waiting, { status: 499 });
    await assert.rejects(pool.analyze({ delay: 0 }), { status: 503 });
    abort.abort();
    await cancelled;
    assert.equal(pool.stats().queued, 0);
    const next = pool.analyze({ delay: 0 });
    await Promise.all([active, next]);
  } finally {
    await pool.close();
  }
});

test('prazo inclui a fila e o pool volta a aceitar trabalho após um timeout', async () => {
  const pool = new AnalysisPool({ size: 1, queueLimit: 2, timeoutMs: 250, workerUrl });
  try {
    await waitUntilReady(pool);
    const active = assert.rejects(pool.analyze({ delay: 2000 }), { status: 504 });
    const queued = assert.rejects(pool.analyze({ delay: 0 }), { status: 504 });
    await Promise.all([active, queued]);
    assert.equal(pool.stats().queued, 0);
    await waitUntilReady(pool);
    await pool.analyze({ delay: 0 });
  } finally {
    await pool.close();
  }
});

test('o fechamento resolve tarefas pendentes sem deixar o cliente esperando', async () => {
  const pool = new AnalysisPool({ size: 1, queueLimit: 2, timeoutMs: 2000, workerUrl });
  await waitUntilReady(pool);
  const active = assert.rejects(pool.analyze({ delay: 500 }), { status: 503 });
  const queued = assert.rejects(pool.analyze({ delay: 0 }), { status: 503 });
  await pool.close();
  await Promise.all([active, queued]);
  await assert.rejects(pool.analyze({ delay: 0 }), { status: 503 });
});

test('erro do analisador não impede a próxima análise no mesmo worker', async () => {
  const pool = new AnalysisPool({ size: 1, queueLimit: 2, timeoutMs: 2000 });
  try {
    await waitUntilReady(pool);
    await assert.rejects(pool.analyze(null), { status: 500 });
    const report = await pool.analyze({ code: 'const n = 1;', filename: 'app.js' });
    assert.equal(report.summary.total, 0);
    assert.equal(pool.stats().ready, 1);
  } finally {
    await pool.close();
  }
});

test('entrada não serializável rejeita a tarefa e o pool repõe o worker', async () => {
  const pool = new AnalysisPool({ size: 1, queueLimit: 2, timeoutMs: 2000, workerUrl });
  try {
    await waitUntilReady(pool);
    await assert.rejects(pool.analyze({ callback: () => {} }), { status: 503 });
    await waitUntilReady(pool);
    await pool.analyze({ delay: 0 });
    assert.equal(pool.stats().busy, 0);
  } finally {
    await pool.close();
  }
});

test('sinal já cancelado não ocupa a fila nem o worker', async () => {
  const pool = new AnalysisPool({ size: 1, queueLimit: 2, timeoutMs: 2000, workerUrl });
  try {
    await assert.rejects(pool.analyze({ delay: 0 }, { signal: AbortSignal.abort() }), { status: 499 });
    assert.equal(pool.stats().queued, 0);
    assert.equal(pool.stats().busy, 0);
  } finally {
    await pool.close();
  }
});
