import { Router } from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { runSubmission } from '../execution/runner.js';
import { QueueFullError } from '../execution/concurrencyLimiter.js';
import {
  unlockNextExercise,
  syncProgressForPractice,
  getEnrollment,
  getLinkById,
  isLinkOpen,
  linkStatusMessage,
} from '../practices/service.js';

const router = Router();
router.use(requireAuth);

function getExerciseWithPractice(id) {
  return db
    .prepare(
      `SELECT e.*, p.owner_id AS practice_owner_id, p.id AS practice_id
       FROM exercises e JOIN practices p ON p.id = e.practice_id
       WHERE e.id = ?`
    )
    .get(id);
}

function getTests(exerciseId) {
  return db.prepare('SELECT * FROM tests WHERE exercise_id = ? ORDER BY order_index ASC').all(exerciseId);
}

function publicTests(tests) {
  return tests.filter((t) => !t.hidden);
}

function validateExercisePayload({ title, tests }) {
  if (typeof title !== 'string' || !title.trim()) return 'El título es requerido.';
  if (!Array.isArray(tests) || tests.length === 0) return 'Agrega al menos un caso de prueba.';
  for (const t of tests) {
    if (typeof t.name !== 'string' || !t.name.trim()) return 'Cada caso necesita un nombre.';
    if (typeof t.expected !== 'string' || !t.expected.trim()) {
      return 'Cada caso necesita una salida esperada.';
    }
  }
  return null;
}

router.patch('/:id', (req, res) => {
  if (req.userRole !== 'docente') return res.status(403).json({ error: 'No tienes permiso para esta acción.' });

  const exercise = getExerciseWithPractice(Number(req.params.id));
  if (!exercise) return res.status(404).json({ error: 'Ejercicio no encontrado.' });
  if (exercise.practice_owner_id !== req.userId) {
    return res.status(403).json({ error: 'No tienes permiso sobre este ejercicio.' });
  }

  const { title, description, difficulty, starterCode, tests } = req.body || {};
  const error = validateExercisePayload({ title, tests });
  if (error) return res.status(400).json({ error });

  db.transaction(() => {
    db.prepare(
      `UPDATE exercises SET title = ?, description = ?, difficulty = ?, starter_code = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(title.trim(), (description || '').trim(), difficulty || 'facil', starterCode || '', exercise.id);

    db.prepare('DELETE FROM tests WHERE exercise_id = ?').run(exercise.id);
    const insertTest = db.prepare(
      'INSERT INTO tests (exercise_id, order_index, name, stdin, expected, hidden) VALUES (?, ?, ?, ?, ?, ?)'
    );
    tests.forEach((t, i) =>
      insertTest.run(exercise.id, i, t.name.trim(), t.stdin || '', t.expected, t.hidden ? 1 : 0)
    );
  })();

  res.json({ ok: true });
});

router.delete('/:id', (req, res) => {
  if (req.userRole !== 'docente') return res.status(403).json({ error: 'No tienes permiso para esta acción.' });

  const exercise = getExerciseWithPractice(Number(req.params.id));
  if (!exercise) return res.status(404).json({ error: 'Ejercicio no encontrado.' });
  if (exercise.practice_owner_id !== req.userId) {
    return res.status(403).json({ error: 'No tienes permiso sobre este ejercicio.' });
  }

  db.prepare('DELETE FROM exercises WHERE id = ?').run(exercise.id);
  syncProgressForPractice(exercise.practice_id);
  res.json({ ok: true });
});

function requireUnlocked(req, res, next) {
  const exercise = getExerciseWithPractice(Number(req.params.id));
  if (!exercise) return res.status(404).json({ error: 'Ejercicio no encontrado.' });

  const enrollment = getEnrollment(req.userId, exercise.practice_id);
  if (!enrollment) return res.status(403).json({ error: 'No estás inscrito en esta práctica.' });

  const link = getLinkById(enrollment.link_id);
  if (!isLinkOpen(link)) {
    return res.status(403).json({ error: linkStatusMessage(link) || 'Este enlace ya no está disponible.' });
  }

  const progress = db
    .prepare('SELECT * FROM progress WHERE user_id = ? AND link_id = ? AND exercise_id = ?')
    .get(req.userId, link.id, exercise.id);

  if (!progress || progress.status === 'locked') {
    return res.status(403).json({ error: 'Este ejercicio todavía está bloqueado.' });
  }

  req.exercise = exercise;
  req.progress = progress;
  req.linkId = link.id;
  next();
}

router.post('/:id/reset', requireUnlocked, (req, res) => {
  // Only resets *this* exercise's own progress row (code, attempts, status)
  // back to its starting point. Other exercises' unlocked/completed state is
  // untouched, so a student can redo one exercise without losing the rest
  // of their advance in the practice.
  db.prepare(
    `UPDATE progress SET last_code = ?, attempts = 0, status = 'unlocked', completed_at = NULL, updated_at = datetime('now')
     WHERE user_id = ? AND link_id = ? AND exercise_id = ?`
  ).run(req.exercise.starter_code, req.userId, req.linkId, req.exercise.id);

  res.json({ code: req.exercise.starter_code, status: 'unlocked', attempts: 0 });
});

router.get('/:id', requireUnlocked, (req, res) => {
  const tests = getTests(req.exercise.id);
  res.json({
    exercise: {
      id: req.exercise.id,
      practiceId: req.exercise.practice_id,
      orderIndex: req.exercise.order_index,
      title: req.exercise.title,
      description: req.exercise.description,
      difficulty: req.exercise.difficulty,
      code: req.progress.last_code ?? req.exercise.starter_code,
      status: req.progress.status,
      attempts: req.progress.attempts,
      publicTests: publicTests(tests).map(({ name, stdin, expected }) => ({ name, stdin, expected })),
      hiddenTestCount: tests.length - publicTests(tests).length,
    },
  });
});

router.post('/:id/run', requireUnlocked, async (req, res) => {
  const { code } = req.body || {};
  if (typeof code !== 'string' || !code.trim()) {
    return res.status(400).json({ error: 'El código no puede estar vacío.' });
  }

  db.prepare(
    `UPDATE progress SET last_code = ?, updated_at = datetime('now') WHERE user_id = ? AND link_id = ? AND exercise_id = ?`
  ).run(code, req.userId, req.linkId, req.exercise.id);

  const tests = publicTests(getTests(req.exercise.id));
  try {
    const { compileError, results } = await runSubmission({ code, tests });
    res.json({ compileError, results, allPassed: !compileError && results.every((r) => r.passed) });
  } catch (err) {
    if (err instanceof QueueFullError) return res.status(503).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
});

router.post('/:id/submit', requireUnlocked, async (req, res) => {
  const { code } = req.body || {};
  if (typeof code !== 'string' || !code.trim()) {
    return res.status(400).json({ error: 'El código no puede estar vacío.' });
  }

  const tests = getTests(req.exercise.id);
  let compileError, results;
  try {
    ({ compileError, results } = await runSubmission({ code, tests }));
  } catch (err) {
    if (err instanceof QueueFullError) return res.status(503).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
  const allPassed = !compileError && results.length > 0 && results.every((r) => r.passed);

  db.transaction(() => {
    db.prepare(
      `UPDATE progress
       SET last_code = ?, attempts = attempts + 1, updated_at = datetime('now'),
           status = CASE WHEN ? THEN 'completed' ELSE status END,
           completed_at = CASE WHEN ? AND completed_at IS NULL THEN datetime('now') ELSE completed_at END
       WHERE user_id = ? AND link_id = ? AND exercise_id = ?`
    ).run(code, allPassed ? 1 : 0, allPassed ? 1 : 0, req.userId, req.linkId, req.exercise.id);
  })();

  const nextExercise = allPassed
    ? unlockNextExercise(req.userId, req.linkId, req.exercise.practice_id, req.exercise.id)
    : null;

  res.json({ compileError, results, allPassed, unlockedNextExerciseId: nextExercise?.id ?? null });
});

export default router;
