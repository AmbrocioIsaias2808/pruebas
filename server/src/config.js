import 'dotenv/config';
import os from 'node:os';

export const config = {
  port: Number(process.env.PORT) || 4000,
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
  // 'docker' (recommended, sandboxed) or 'subprocess' (dev-only fallback, NOT isolated).
  executionMode: process.env.EXECUTION_MODE === 'subprocess' ? 'subprocess' : 'docker',
  dockerImage: process.env.DOCKER_RUNNER_IMAGE || 'cpp-judge-runner',
  compileTimeoutMs: Number(process.env.COMPILE_TIMEOUT_MS) || 10_000,
  runTimeoutMs: Number(process.env.RUN_TIMEOUT_MS) || 5_000,
  maxOutputBytes: Number(process.env.MAX_OUTPUT_BYTES) || 64 * 1024,
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  // Caps how many submissions compile/run in Docker at the same time; the
  // rest wait in a queue instead of all fighting for the same CPU cores.
  maxConcurrentExecutions:
    Number(process.env.MAX_CONCURRENT_EXECUTIONS) || Math.max(2, os.cpus().length * 2),
  maxExecutionQueue: Number(process.env.MAX_EXECUTION_QUEUE) || 50,
};
