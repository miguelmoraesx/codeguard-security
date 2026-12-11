import { parentPort } from 'node:worker_threads';

parentPort.on('message', ({ id, input }) => {
  setTimeout(() => parentPort.postMessage({ id, result: { id } }), input.delay);
});
parentPort.postMessage({ ready: true });
