import { Router } from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { loadExercises, getExercise, getProgressMap, unlockNext } from './loader.js';
import { runSubmission } from '../execution/runner.js';

const router = Router();
router.use(requireAuth);

function publicTests(exercise) {
  return exercise.tests.filter((t) => !t.hidden);
}

router.get('/', (req, res) => {
  const exercises = loadExercises();
  const progress = getProgressMap(req.userId);

  res.json({
    exercises: exercises.map((ex) => {
      const p = progress.get(ex.slug);
      return {
        slug: ex.slug,
        order: ex.order,
        title: ex.title,
        difficulty: ex.difficulty,
        status: p?.status || 'locked',
        attempts: p?.attempts || 0,
      };
    }),
  });
});

router.get('/:slug', (req, res) => {
  const exercise = getExercise(req.params.slug);
  if (!exercise) return res.status(404).json({ error: 'Ejercicio no encontrado.' });

  const progress = getProgressMap(req.userId).get(exercise.slug);
  if (!progress || progress.status === 'locked') {
    return res.status(403).json({ error: 'Este ejercicio todavía está bloqueado.' });
  }

  res.json({
    exercise: {
      slug: exercise.slug,
      order: exercise.order,
      title: exercise.title,
      description: exercise.description,
      difficulty: exercise.difficulty,
      code: progress.last_code ?? exercise.starterCode,
      status: progress.status,
      attempts: progress.attempts,
      publicTests: publicTests(exercise).map(({ name, stdin, expected }) => ({ name, stdin, expected })),
      hiddenTestCount: exercise.tests.length - publicTests(exercise).length,
    },
  });
});

function requireUnlocked(req, res, next) {
  const exercise = getExercise(req.params.slug);
  if (!exercise) return res.status(404).json({ error: 'Ejercicio no encontrado.' });

  const progress = getProgressMap(req.userId).get(exercise.slug);
  if (!progress || progress.status === 'locked') {
    return res.status(403).json({ error: 'Este ejercicio todavía está bloqueado.' });
  }

  req.exercise = exercise;
  req.progress = progress;
  next();
}

router.post('/:slug/run', requireUnlocked, async (req, res) => {
  const { code } = req.body || {};
  if (typeof code !== 'string' || !code.trim()) {
    return res.status(400).json({ error: 'El código no puede estar vacío.' });
  }

  db.prepare(
    `UPDATE progress SET last_code = ?, updated_at = datetime('now')
     WHERE user_id = ? AND exercise_slug = ?`
  ).run(code, req.userId, req.exercise.slug);

  const { compileError, results } = await runSubmission({ code, tests: publicTests(req.exercise) });
  res.json({ compileError, results, allPassed: !compileError && results.every((r) => r.passed) });
});

router.post('/:slug/submit', requireUnlocked, async (req, res) => {
  const { code } = req.body || {};
  if (typeof code !== 'string' || !code.trim()) {
    return res.status(400).json({ error: 'El código no puede estar vacío.' });
  }

  const { compileError, results } = await runSubmission({ code, tests: req.exercise.tests });
  const allPassed = !compileError && results.length > 0 && results.every((r) => r.passed);

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE progress
       SET last_code = ?, attempts = attempts + 1, updated_at = datetime('now'),
           status = CASE WHEN ? THEN 'completed' ELSE status END,
           completed_at = CASE WHEN ? AND completed_at IS NULL THEN datetime('now') ELSE completed_at END
       WHERE user_id = ? AND exercise_slug = ?`
    ).run(code, allPassed ? 1 : 0, allPassed ? 1 : 0, req.userId, req.exercise.slug);

    if (allPassed) unlockNext(req.userId, req.exercise.slug);
  });
  tx();

  const exercises = loadExercises();
  const idx = exercises.findIndex((e) => e.slug === req.exercise.slug);
  const nextSlug = allPassed ? exercises[idx + 1]?.slug ?? null : null;

  res.json({ compileError, results, allPassed, unlockedNextSlug: nextSlug });
});

export default router;
