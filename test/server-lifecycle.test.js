import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';

for (const signal of ['SIGINT', 'SIGTERM']) {
  test(`servidor inicia pela CLI e encerra normalmente com ${signal}`, { timeout: 10000 }, async () => {
    const child = spawn(process.execPath, ['src/server.js'], {
      cwd: new URL('../', import.meta.url),
      env: { ...process.env, HOST: '127.0.0.1', PORT: '0', WORKERS: '1', LOG_LEVEL: 'debug' },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const exit = once(child, 'close');
    const logs = [];
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    const lines = createInterface({ input: child.stdout });
    const started = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Servidor não iniciou.')), 5000);
      child.once('error', reject);
      child.once('exit', () => { clearTimeout(timer); reject(new Error('Servidor encerrou antes de iniciar.')); });
      lines.on('line', line => {
        try {
          const entry = JSON.parse(line);
          logs.push(entry);
          if (entry.event === 'server_started') { clearTimeout(timer); resolve(entry); }
        } catch (error) { clearTimeout(timer); reject(error); }
      });
    });
    try {
      const { port } = await started;
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).status, 'ok');
      child.kill(signal);
      assert.deepEqual(await exit, [0, null]);
      assert.ok(logs.some(entry => entry.event === 'http_request' && entry.status === 200));
      assert.ok(logs.some(entry => entry.event === 'server_stopping' && entry.signal === signal));
      assert.equal(stderr, '');
    } finally {
      if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await exit; }
      lines.close();
    }
  });
}
