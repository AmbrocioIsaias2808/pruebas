import { Router } from 'express';
import db from '../db.js';
import { getPracticeById, syncProgressForPractice } from '../practices/service.js';

// Mounted at /api/practices/:practiceId/exercises (mergeParams to read practiceId).
const router = Router({ mergeParams: true });

function ownedPracticeOr404(req, res) {
  const practice = getPracticeById(Number(req.params.practiceId));
  if (!practice) {
    res.status(404).json({ error: 'Práctica no encontrada.' });
    return null;
  }
  if (practice.owner_id !== req.userId) {
    res.status(403).json({ error: 'No tienes permiso sobre esta práctica.' });
    return null;
  }
  return practice;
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

router.post('/', (req, res) => {
  const practice = ownedPracticeOr404(req, res);
  if (!practice) return;

  const { title, description, difficulty, starterCode, tests } = req.body || {};
  const error = validateExercisePayload({ title, tests });
  if (error) return res.status(400).json({ error });

  const nextOrder =
    db
      .prepare('SELECT COALESCE(MAX(order_index), 0) + 1 AS n FROM exercises WHERE practice_id = ?')
      .get(practice.id).n || 1;

  const exerciseId = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO exercises (practice_id, order_index, title, description, difficulty, starter_code)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(practice.id, nextOrder, title.trim(), (description || '').trim(), difficulty || 'facil', starterCode || '');

    const insertTest = db.prepare(
      'INSERT INTO tests (exercise_id, order_index, name, stdin, expected, hidden) VALUES (?, ?, ?, ?, ?, ?)'
    );
    tests.forEach((t, i) =>
      insertTest.run(info.lastInsertRowid, i, t.name.trim(), t.stdin || '', t.expected, t.hidden ? 1 : 0)
    );

    return info.lastInsertRowid;
  })();

  syncProgressForPractice(practice.id);
  res.status(201).json({ exerciseId });
});

export default router;
