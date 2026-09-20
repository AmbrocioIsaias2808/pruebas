import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { truncate } from './processUtils.js';
import * as dockerBackend from './dockerRunner.js';
import * as subprocessBackend from './subprocessRunner.js';
import { withExecutionSlot } from './concurrencyLimiter.js';

const backend = config.executionMode === 'docker' ? dockerBackend : subprocessBackend;

if (config.executionMode === 'subprocess') {
  console.warn(
    '[cpp-judge] EXECUTION_MODE=subprocess: el código del estudiante corre SIN aislamiento de contenedor. ' +
      'Solo para desarrollo local; en producción usa EXECUTION_MODE=docker.'
  );
}

/** Normalizes line endings and trailing whitespace so cosmetic differences don't fail a test. */
function normalize(text) {
  return (text ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .join('\n')
    .trim();
}

function makeTempDir() {
  const dir = path.join(os.tmpdir(), 'cpp-judge', crypto.randomUUID());
  fs.mkdirSync(dir, { recursive: true, mode: 0o777 });
  // mkdirSync's mode is masked by the process umask, so the dir can end up
  // without write access for the container's non-root user; chmod bypasses umask.
  fs.chmodSync(dir, 0o777);
  return dir;
}

function cleanup(dir) {
  fs.rm(dir, { recursive: true, force: true }, () => {});
}

/**
 * Compiles `code` and runs it against every test case.
 * Returns { compileError, results } — results[i] omits stdin/expected/actual
 * for hidden tests so the client only ever gets a pass/fail signal for those.
 */
export function runSubmission({ code, tests }) {
  return withExecutionSlot(() => runSubmissionNow({ code, tests }));
}

async function runSubmissionNow({ code, tests }) {
  const tempDir = makeTempDir();
  try {
    fs.writeFileSync(path.join(tempDir, 'main.cpp'), code, { mode: 0o644 });

    const compileResult = await backend.compile(tempDir);
    if (!compileResult.success) {
      const message = compileResult.timedOut
        ? 'Tiempo de compilación excedido.'
        : truncate(compileResult.stderr || compileResult.stdout || 'Error de compilación desconocido.');
      return { compileError: message, results: [] };
    }

    const results = [];
    for (const test of tests) {
      const runResult = await backend.run(tempDir, test.stdin ?? '');
      const actualNormalized = normalize(runResult.stdout);
      const expectedNormalized = normalize(test.expected);
      const crashed = !runResult.timedOut && runResult.code !== 0;
      const passed = !runResult.timedOut && !crashed && actualNormalized === expectedNormalized;

      results.push({
        name: test.name,
        hidden: !!test.hidden,
        passed,
        timedOut: runResult.timedOut,
        crashed,
        ...(test.hidden
          ? {}
          : {
              stdin: test.stdin ?? '',
              expected: test.expected,
              actual: truncate(runResult.stdout),
              stderr: crashed ? truncate(runResult.stderr) : undefined,
            }),
      });
    }

    return { compileError: null, results };
  } finally {
    cleanup(tempDir);
  }
}
