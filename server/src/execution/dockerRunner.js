import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { config } from '../config.js';
import { runProcess } from './processUtils.js';

// Resource limits applied to every container: no network, capped memory/CPU,
// a small process table, no privilege escalation, and a read-only root
// filesystem (the workdir bind mount and /tmp tmpfs are the only writable
// paths a student's code can reach).
function hardeningFlags() {
  return [
    '--network', 'none',
    '--memory', '256m',
    '--memory-swap', '256m',
    '--cpus', '0.5',
    '--pids-limit', '64',
    '--security-opt', 'no-new-privileges',
    '--cap-drop', 'ALL',
    '--read-only',
    '--tmpfs', '/tmp:rw,size=32m,mode=1777',
    '--user', '1000:1000',
  ];
}

function killContainer(name) {
  try {
    execFileSync('docker', ['kill', name], { stdio: 'ignore' });
  } catch {
    // Already exited; nothing to do.
  }
}

export async function compile(tempDir) {
  const name = `cppjudge-compile-${crypto.randomUUID()}`;
  const args = [
    'run', '--rm', '--name', name,
    ...hardeningFlags(),
    '-v', `${tempDir}:/sandbox:rw`,
    '--workdir', '/sandbox',
    config.dockerImage,
    // -O1 instead of -O2: these are correctness checks on small student
    // programs, not perf-sensitive builds, and -O1 compiles ~2x faster than
    // -O2 for a negligible run-time difference — that matters when many
    // submissions are compiling concurrently.
    'g++', '-O1', '-std=c++17', '-Wall', '-o', 'prog', 'main.cpp',
  ];

  const result = await runProcess('docker', args, {
    timeoutMs: config.compileTimeoutMs,
    onTimeoutKill: () => killContainer(name),
  });

  return { success: result.code === 0 && !result.timedOut, ...result };
}

export async function run(tempDir, stdin) {
  const name = `cppjudge-run-${crypto.randomUUID()}`;
  const args = [
    'run', '--rm', '-i', '--name', name,
    ...hardeningFlags(),
    '-v', `${tempDir}:/sandbox:ro`,
    '--workdir', '/sandbox',
    config.dockerImage,
    './prog',
  ];

  return runProcess('docker', args, {
    input: stdin,
    timeoutMs: config.runTimeoutMs,
    onTimeoutKill: () => killContainer(name),
  });
}
