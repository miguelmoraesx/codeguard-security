import { parentPort } from 'node:worker_threads';
import { analyze } from './analyzer.js';

parentPort.on('message', ({ id, input }) => {
  try {
    const started = performance.now();
    const result = analyze(input);
    result.meta.durationMs = Number((performance.now() - started).toFixed(3));
    parentPort.postMessage({ id, result });
  } catch {
    parentPort.postMessage({ id, error: true });
  }
});

parentPort.postMessage({ ready: true });
