import { Worker } from 'node:worker_threads';

function taskError(status, message) {
  return Object.assign(new Error(message), { status });
}

export class AnalysisPool {
  #workers = new Set();
  #queue = [];
  #sequence = 0;
  #closed = false;
  #terminating = new Set();
  #restarts = new Set();

  constructor({ size, queueLimit, timeoutMs, workerUrl = new URL('./analysis-worker.js', import.meta.url) }) {
    this.size = size;
    this.queueLimit = queueLimit;
    this.timeoutMs = timeoutMs;
    this.workerUrl = workerUrl;
    for (let index = 0; index < size; index++) this.#spawn();
  }

  #spawn() {
    const worker = new Worker(this.workerUrl);
    const state = { worker, ready: false, task: null };
    this.#workers.add(state);
    worker.on('message', message => {
      if (!this.#workers.has(state)) return;
      if (message.ready) {
        state.ready = true;
      } else {
        const task = state.task;
        if (!task || task.id !== message.id) return;
        state.task = null;
        if (message.error) task.reject(taskError(500, 'Falha no motor de análise.'));
        else task.resolve(message.result);
      }
      this.#drain();
    });
    worker.once('error', () => this.#retire(state));
    worker.once('exit', () => this.#retire(state));
  }

  #terminate(worker) {
    const termination = worker.terminate();
    this.#terminating.add(termination);
    termination.then(
      () => this.#terminating.delete(termination),
      () => this.#terminating.delete(termination)
    );
    return termination;
  }

  #retire(state) {
    if (!this.#workers.delete(state)) return;
    state.task?.reject(taskError(503, 'Worker indisponível. Tente novamente.'));
    const termination = this.#terminate(state.worker);
    if (this.#closed) return;
    // Evita repor em loop caso uma falha de inicialização persista.
    const restart = setTimeout(async () => {
      await Promise.allSettled([termination]);
      this.#restarts.delete(restart);
      if (!this.#closed) this.#spawn();
    }, 150);
    this.#restarts.add(restart);
  }

  #drain() {
    for (const state of this.#workers) {
      if (!state.ready || state.task || this.#queue.length === 0) continue;
      const task = this.#queue.shift();
      task.state = state;
      state.task = task;
      try {
        state.worker.postMessage({ id: task.id, input: task.input });
        task.input = undefined;
      } catch {
        this.#retire(state);
      }
    }
  }

  analyze(input, { signal } = {}) {
    if (this.#closed) return Promise.reject(taskError(503, 'Serviço em encerramento.'));
    if (signal?.aborted) return Promise.reject(taskError(499, 'Análise cancelada.'));
    if (this.#queue.length >= this.queueLimit) {
      return Promise.reject(taskError(503, 'Fila cheia. Tente novamente.'));
    }

    return new Promise((resolve, reject) => {
      let timer;
      const task = {
        id: ++this.#sequence,
        input,
        state: null,
        resolve: value => { cleanup(); resolve(value); },
        reject: error => { cleanup(); reject(error); }
      };
      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        task.input = undefined;
      };
      const stop = error => {
        if (task.state) {
          // Desocupa a capacidade somente após parar o worker.
          task.state.task = null;
          this.#retire(task.state);
        } else {
          const index = this.#queue.indexOf(task);
          if (index !== -1) this.#queue.splice(index, 1);
        }
        task.reject(error);
      };
      const onAbort = () => stop(taskError(499, 'Análise cancelada.'));
      signal?.addEventListener('abort', onAbort, { once: true });
      timer = setTimeout(() => stop(taskError(504, 'A análise excedeu o tempo permitido.')), this.timeoutMs);
      this.#queue.push(task);
      this.#drain();
    });
  }

  stats() {
    const workers = [...this.#workers];
    return {
      workers: this.size,
      ready: workers.filter(state => state.ready).length,
      busy: workers.filter(state => state.task).length,
      queued: this.#queue.length,
      queueLimit: this.queueLimit
    };
  }

  async close() {
    this.#closed = true;
    for (const restart of this.#restarts) clearTimeout(restart);
    this.#restarts.clear();
    const error = taskError(503, 'Serviço em encerramento.');
    for (const task of this.#queue.splice(0)) task.reject(error);
    for (const state of this.#workers) {
      state.task?.reject(error);
      state.task = null;
      this.#terminate(state.worker);
    }
    this.#workers.clear();
    await Promise.allSettled([...this.#terminating]);
  }
}
