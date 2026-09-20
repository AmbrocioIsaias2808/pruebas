import { config } from '../config.js';

// Bounds how many submissions compile/run in Docker at once. Without this,
// a classroom burst (e.g. "todos den enviar ahora") spawns one container per
// student simultaneously; past a handful of concurrent containers the shared
// CPU gets so oversubscribed that compiles/runs blow past their own timeouts
// and correct solutions get reported as failures. Queueing the excess keeps
// submissions slower under load instead of wrongly failing them.
export class QueueFullError extends Error {
  constructor(message) {
    super(message);
    this.name = 'QueueFullError';
  }
}

let active = 0;
const queue = [];

export function withExecutionSlot(fn) {
  return new Promise((resolve, reject) => {
    const start = () => {
      active += 1;
      fn().then(resolve, reject).finally(() => {
        active -= 1;
        const next = queue.shift();
        if (next) next();
      });
    };

    if (active < config.maxConcurrentExecutions) {
      start();
      return;
    }
    if (queue.length >= config.maxExecutionQueue) {
      reject(
        new QueueFullError('El servidor está saturado en este momento. Intenta de nuevo en unos segundos.')
      );
      return;
    }
    queue.push(start);
  });
}
