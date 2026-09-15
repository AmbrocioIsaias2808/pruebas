import { spawn } from 'node:child_process';
import { config } from '../config.js';

/**
 * Runs a command, feeds it optional stdin, and collects stdout/stderr up to
 * config.maxOutputBytes. Enforces timeoutMs by killing the process (and,
 * when onTimeoutKill is given, an extra cleanup step like `docker kill`).
 */
export function runProcess(command, args, { input, timeoutMs, cwd, onTimeoutKill } = {}) {
  return new Promise((resolve) => {
    const proc = spawn(command, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      if (onTimeoutKill) onTimeoutKill();
      proc.kill('SIGKILL');
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      if (stdout.length < config.maxOutputBytes) stdout += chunk.toString('utf8');
    });
    proc.stderr.on('data', (chunk) => {
      if (stderr.length < config.maxOutputBytes) stderr += chunk.toString('utf8');
    });

    proc.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: `${stderr}\n${err.message}`, timedOut });
    });

    proc.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });

    if (input) proc.stdin.write(input);
    proc.stdin.end();
  });
}

export function truncate(text, limit = config.maxOutputBytes) {
  if (!text) return text;
  return text.length > limit ? `${text.slice(0, limit)}\n… (salida truncada)` : text;
}
