import 'dotenv/config';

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
};
