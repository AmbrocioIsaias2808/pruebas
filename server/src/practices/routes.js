import { Router } from 'express';
import db from '../db.js';
import { requireAuth, requireRole, optionalAuth, signToken } from '../middleware/auth.js';
import { userView } from '../auth/routes.js';
import { findOrCreateQuickUser, QuickJoinError } from '../auth/quickJoin.js';
import {
  createPracticeCode,
  getPracticeByCode,
  getPracticeById,
  listExercisesForPractice,
  enrollUserInPractice,
} from './service.js';

const router = Router();

function ownedPracticeOr404(req, res) {
  const practice = getPracticeById(Number(req.params.id));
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

router.get('/mine', requireAuth, (req, res) => {
  if (req.userRole === 'docente') {
    const practices = db
      .prepare(
        `SELECT p.*,
                (SELECT COUNT(*) FROM exercises e WHERE e.practice_id = p.id) AS exercise_count,
                (SELECT COUNT(*) FROM enrollments en WHERE en.practice_id = p.id) AS student_count
         FROM practices p
         WHERE p.owner_id = ?
         ORDER BY p.created_at DESC`
      )
      .all(req.userId);

    return res.json({
      practices: practices.map((p) => ({
        id: p.id,
        code: p.code,
        title: p.title,
        description: p.description,
        exerciseCount: p.exercise_count,
        studentCount: p.student_count,
      })),
    });
  }

  const practices = db
    .prepare(
      `SELECT p.*,
              (SELECT COUNT(*) FROM exercises e WHERE e.practice_id = p.id) AS exercise_count,
              (SELECT COUNT(*) FROM progress pr
                 JOIN exercises e ON e.id = pr.exercise_id
                WHERE e.practice_id = p.id AND pr.user_id = ? AND pr.status = 'completed') AS completed_count
       FROM practices p
       JOIN enrollments en ON en.practice_id = p.id
       WHERE en.user_id = ?
       ORDER BY en.enrolled_at DESC`
    )
    .all(req.userId, req.userId);

  res.json({
    practices: practices.map((p) => ({
      id: p.id,
      code: p.code,
      title: p.title,
      description: p.description,
      exerciseCount: p.exercise_count,
      completedCount: p.completed_count,
    })),
  });
});

router.post('/', requireAuth, requireRole('docente'), (req, res) => {
  const { title, description } = req.body || {};
  if (typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ error: 'El título es requerido.' });
  }

  const code = createPracticeCode();
  const info = db
    .prepare('INSERT INTO practices (code, title, description, owner_id) VALUES (?, ?, ?, ?)')
    .run(code, title.trim(), (description || '').trim(), req.userId);

  const practice = getPracticeById(info.lastInsertRowid);
  res.status(201).json({ practice });
});

router.get('/by-code/:code', optionalAuth, (req, res) => {
  const practice = getPracticeByCode(req.params.code);
  if (!practice) return res.status(404).json({ error: 'No existe una práctica con ese código.' });

  const owner = db.prepare('SELECT display_name FROM users WHERE id = ?').get(practice.owner_id);
  const exerciseCount = db
    .prepare('SELECT COUNT(*) AS c FROM exercises WHERE practice_id = ?')
    .get(practice.id).c;

  res.json({
    practice: {
      id: practice.id,
      code: practice.code,
      title: practice.title,
      description: practice.description,
      ownerName: owner?.display_name || null,
      exerciseCount,
    },
  });
});

router.post('/by-code/:code/join', optionalAuth, (req, res) => {
  const practice = getPracticeByCode(req.params.code);
  if (!practice) return res.status(404).json({ error: 'No existe una práctica con ese código.' });

  if (req.userId) {
    enrollUserInPractice(req.userId, practice.id);
    return res.json({ practiceId: practice.id });
  }

  const { controlNumber, displayName } = req.body || {};
  try {
    const user = findOrCreateQuickUser({ controlNumber, displayName });
    enrollUserInPractice(user.id, practice.id);
    res.json({ token: signToken(user), user: userView(user), practiceId: practice.id });
  } catch (err) {
    if (err instanceof QuickJoinError) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

router.get('/:id/exercises', requireAuth, (req, res) => {
  const practice = getPracticeById(Number(req.params.id));
  if (!practice) return res.status(404).json({ error: 'Práctica no encontrada.' });

  const isOwner = practice.owner_id === req.userId;
  const enrolled = db
    .prepare('SELECT 1 FROM enrollments WHERE user_id = ? AND practice_id = ?')
    .get(req.userId, practice.id);

  if (!isOwner && !enrolled) {
    return res.status(403).json({ error: 'No estás inscrito en esta práctica.' });
  }

  const exercises = listExercisesForPractice(practice.id).map((ex) => {
    const progress = db
      .prepare('SELECT * FROM progress WHERE user_id = ? AND exercise_id = ?')
      .get(req.userId, ex.id);
    return {
      id: ex.id,
      orderIndex: ex.order_index,
      title: ex.title,
      difficulty: ex.difficulty,
      status: progress?.status || (isOwner ? 'unlocked' : 'locked'),
      attempts: progress?.attempts || 0,
    };
  });

  res.json({
    practice: { id: practice.id, code: practice.code, title: practice.title, description: practice.description },
    exercises,
  });
});

router.get('/:id', requireAuth, requireRole('docente'), (req, res) => {
  const practice = ownedPracticeOr404(req, res);
  if (!practice) return;

  const exercises = listExercisesForPractice(practice.id).map((ex) => {
    const tests = db
      .prepare('SELECT * FROM tests WHERE exercise_id = ? ORDER BY order_index ASC')
      .all(ex.id);
    return {
      id: ex.id,
      orderIndex: ex.order_index,
      title: ex.title,
      description: ex.description,
      difficulty: ex.difficulty,
      starterCode: ex.starter_code,
      tests: tests.map((t) => ({
        id: t.id,
        name: t.name,
        stdin: t.stdin,
        expected: t.expected,
        hidden: !!t.hidden,
      })),
    };
  });

  res.json({
    practice: { id: practice.id, code: practice.code, title: practice.title, description: practice.description },
    exercises,
  });
});

router.patch('/:id', requireAuth, requireRole('docente'), (req, res) => {
  const practice = ownedPracticeOr404(req, res);
  if (!practice) return;

  const { title, description } = req.body || {};
  if (typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ error: 'El título es requerido.' });
  }

  db.prepare('UPDATE practices SET title = ?, description = ? WHERE id = ?').run(
    title.trim(),
    (description || '').trim(),
    practice.id
  );
  res.json({ practice: getPracticeById(practice.id) });
});

router.get('/:id/roster', requireAuth, requireRole('docente'), (req, res) => {
  const practice = ownedPracticeOr404(req, res);
  if (!practice) return;

  const exerciseCount = db
    .prepare('SELECT COUNT(*) AS c FROM exercises WHERE practice_id = ?')
    .get(practice.id).c;

  const students = db
    .prepare(
      `SELECT u.id, u.display_name, u.control_number, en.enrolled_at,
              (SELECT COUNT(*) FROM progress pr JOIN exercises e ON e.id = pr.exercise_id
                WHERE e.practice_id = ? AND pr.user_id = u.id AND pr.status = 'completed') AS completed_count,
              (SELECT COALESCE(SUM(pr.attempts), 0) FROM progress pr JOIN exercises e ON e.id = pr.exercise_id
                WHERE e.practice_id = ? AND pr.user_id = u.id) AS total_attempts
       FROM users u
       JOIN enrollments en ON en.user_id = u.id
       WHERE en.practice_id = ?
       ORDER BY u.display_name ASC`
    )
    .all(practice.id, practice.id, practice.id);

  res.json({
    exerciseCount,
    students: students.map((s) => ({
      id: s.id,
      displayName: s.display_name,
      controlNumber: s.control_number,
      enrolledAt: s.enrolled_at,
      completedCount: s.completed_count,
      totalAttempts: s.total_attempts,
    })),
  });
});

router.get('/:id/students/:userId', requireAuth, requireRole('docente'), (req, res) => {
  const practice = ownedPracticeOr404(req, res);
  if (!practice) return;

  const student = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.userId));
  if (!student) return res.status(404).json({ error: 'Alumno no encontrado.' });

  const exercises = listExercisesForPractice(practice.id).map((ex) => {
    const progress = db
      .prepare('SELECT * FROM progress WHERE user_id = ? AND exercise_id = ?')
      .get(student.id, ex.id);
    return {
      id: ex.id,
      title: ex.title,
      orderIndex: ex.order_index,
      status: progress?.status || 'locked',
      attempts: progress?.attempts || 0,
      completedAt: progress?.completed_at || null,
      lastCode: progress?.last_code || null,
    };
  });

  res.json({
    student: { id: student.id, displayName: student.display_name, controlNumber: student.control_number },
    exercises,
  });
});

export default router;
