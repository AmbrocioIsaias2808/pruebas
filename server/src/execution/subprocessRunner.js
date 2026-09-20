import path from 'node:path';
import { config } from '../config.js';
import { runProcess } from './processUtils.js';

// DEV-ONLY fallback used when Docker isn't available in the environment.
// It compiles and runs student code as a plain host process: there is no
// network/memory/filesystem isolation beyond a timeout. Never use this mode
// for an internet-facing deployment — set EXECUTION_MODE=docker instead.

export async function compile(tempDir) {
  const result = await runProcess(
    'g++',
    ['-O1', '-std=c++17', '-Wall', '-o', 'prog', 'main.cpp'],
    { cwd: tempDir, timeoutMs: config.compileTimeoutMs }
  );
  return { success: result.code === 0 && !result.timedOut, ...result };
}

export async function run(tempDir, stdin) {
  return runProcess(path.join(tempDir, 'prog'), [], {
    input: stdin,
    timeoutMs: config.runTimeoutMs,
    cwd: tempDir,
  });
}
