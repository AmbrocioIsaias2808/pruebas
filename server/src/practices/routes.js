import { Router } from 'express';
import db from '../db.js';
import { requireAuth, requireRole, optionalAuth, signToken } from '../middleware/auth.js';
import { userView } from '../auth/routes.js';
import { findOrCreateQuickUser, QuickJoinError } from '../auth/quickJoin.js';
import {
  createPracticeCode,
  createUniqueCode,
  getPracticeById,
  listExercisesForPractice,
  getLinkByCode,
  getLinkById,
  listLinksForPractice,
  isLinkOpen,
  linkStatusMessage,
  getEnrollment,
  enrollUserInLink,
} from './service.js';

const router = Router();

function practiceView(p) {
  return { id: p.id, title: p.title, description: p.description, ownerId: p.owner_id, createdAt: p.created_at };
}

function linkView(link) {
  return {
    id: link.id,
    practiceId: link.practice_id,
    code: link.code,
    name: link.name,
    description: link.description,
    activeByDates: !!link.active_by_dates,
    startDate: link.start_date,
    endDate: link.end_date,
    active: !!link.active,
    createdAt: link.created_at,
    open: isLinkOpen(link),
  };
}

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

/** Loads a link + its parent practice, checking the requesting docente owns it. */
function ownedLinkOr404(req, res) {
  const link = getLinkById(req.params.linkId);
  if (!link) {
    res.status(404).json({ error: 'Enlace no encontrado.' });
    return null;
  }
  const practice = getPracticeById(link.practice_id);
  if (!practice || practice.owner_id !== req.userId) {
    res.status(403).json({ error: 'No tienes permiso sobre este enlace.' });
    return null;
  }
  return { link, practice };
}

function validateLinkPayload({ name, activeByDates, startDate, endDate }) {
  if (typeof name !== 'string' || !name.trim()) return 'El nombre del enlace es requerido.';
  if (activeByDates && !startDate && !endDate) {
    return 'Si activas el control por fechas, define al menos una fecha de inicio o de cierre.';
  }
  if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
    return 'La fecha de inicio no puede ser posterior a la de cierre.';
  }
  return null;
}

router.get('/mine', requireAuth, (req, res) => {
  if (req.userRole === 'docente') {
    const practices = db
      .prepare(
        `SELECT p.*,
                (SELECT COUNT(*) FROM exercises e WHERE e.practice_id = p.id) AS exercise_count,
                (SELECT COUNT(*) FROM enrollments en WHERE en.practice_id = p.id) AS student_count,
                (SELECT COUNT(*) FROM practice_links pl WHERE pl.practice_id = p.id) AS link_count
         FROM practices p
         WHERE p.owner_id = ?
         ORDER BY p.created_at DESC`
      )
      .all(req.userId);

    return res.json({
      practices: practices.map((p) => ({
        id: p.id,
        title: p.title,
        description: p.description,
        exerciseCount: p.exercise_count,
        studentCount: p.student_count,
        linkCount: p.link_count,
      })),
    });
  }

  const practices = db
    .prepare(
      `SELECT p.*,
              (SELECT COUNT(*) FROM exercises e WHERE e.practice_id = p.id) AS exercise_count,
              (SELECT COUNT(*) FROM progress pr JOIN exercises e ON e.id = pr.exercise_id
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

  res.status(201).json({ practice: practiceView(getPracticeById(info.lastInsertRowid)) });
});

router.get('/by-code/:code', optionalAuth, (req, res) => {
  const link = getLinkByCode(req.params.code);
  if (!link) return res.status(404).json({ error: 'No existe un enlace con ese código.' });

  const practice = getPracticeById(link.practice_id);
  const owner = db.prepare('SELECT display_name FROM users WHERE id = ?').get(practice.owner_id);
  const exerciseCount = db
    .prepare('SELECT COUNT(*) AS c FROM exercises WHERE practice_id = ?')
    .get(practice.id).c;
  const open = isLinkOpen(link);

  res.json({
    practice: {
      id: practice.id,
      title: practice.title,
      description: practice.description,
      ownerName: owner?.display_name || null,
      exerciseCount,
    },
    link: { id: link.id, name: link.name, description: link.description },
    open,
    statusMessage: open ? null : linkStatusMessage(link),
  });
});

router.post('/by-code/:code/join', optionalAuth, (req, res) => {
  const link = getLinkByCode(req.params.code);
  if (!link) return res.status(404).json({ error: 'No existe un enlace con ese código.' });
  if (!isLinkOpen(link)) return res.status(403).json({ error: linkStatusMessage(link) });

  if (req.userId) {
    const existing = getEnrollment(req.userId, link.practice_id);
    if (existing && existing.link_id !== link.id) {
      return res.status(409).json({ error: 'Ya estás inscrito en esta práctica a través de otro enlace.' });
    }
    enrollUserInLink(req.userId, link);
    return res.json({ practiceId: link.practice_id });
  }

  const { controlNumber, displayName } = req.body || {};
  try {
    const user = findOrCreateQuickUser({ controlNumber, displayName });
    const existing = getEnrollment(user.id, link.practice_id);
    if (existing && existing.link_id !== link.id) {
      return res.status(409).json({ error: 'Ya estás inscrito en esta práctica a través de otro enlace.' });
    }
    enrollUserInLink(user.id, link);
    res.json({ token: signToken(user), user: userView(user), practiceId: link.practice_id });
  } catch (err) {
    if (err instanceof QuickJoinError) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

router.get('/:id/exercises', requireAuth, (req, res) => {
  const practice = getPracticeById(Number(req.params.id));
  if (!practice) return res.status(404).json({ error: 'Práctica no encontrada.' });

  const isOwner = practice.owner_id === req.userId;
  const enrollment = getEnrollment(req.userId, practice.id);

  if (!isOwner && !enrollment) {
    return res.status(403).json({ error: 'No estás inscrito en esta práctica.' });
  }

  const exercises = listExercisesForPractice(practice.id).map((ex) => {
    const progress = enrollment
      ? db
          .prepare('SELECT * FROM progress WHERE user_id = ? AND link_id = ? AND exercise_id = ?')
          .get(req.userId, enrollment.link_id, ex.id)
      : null;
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
    practice: { id: practice.id, title: practice.title, description: practice.description },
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

  res.json({ practice: practiceView(practice), exercises });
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
  res.json({ practice: practiceView(getPracticeById(practice.id)) });
});

router.delete('/:id', requireAuth, requireRole('docente'), (req, res) => {
  const practice = ownedPracticeOr404(req, res);
  if (!practice) return;

  // Links, enrollments, tests, progress and exercises all cascade via the
  // FKs declared in db.js (ON DELETE CASCADE) — deleting the practice row
  // is enough.
  db.prepare('DELETE FROM practices WHERE id = ?').run(practice.id);
  res.json({ ok: true });
});

// --- Share links ------------------------------------------------------

router.get('/:id/links', requireAuth, requireRole('docente'), (req, res) => {
  const practice = ownedPracticeOr404(req, res);
  if (!practice) return;

  const links = listLinksForPractice(practice.id).map((link) => {
    const studentCount = db
      .prepare('SELECT COUNT(*) AS c FROM enrollments WHERE link_id = ?')
      .get(link.id).c;
    return { ...linkView(link), studentCount };
  });

  res.json({ links });
});

router.post('/:id/links', requireAuth, requireRole('docente'), (req, res) => {
  const practice = ownedPracticeOr404(req, res);
  if (!practice) return;

  const { name, description, activeByDates, startDate, endDate, active } = req.body || {};
  const error = validateLinkPayload({ name, activeByDates, startDate, endDate });
  if (error) return res.status(400).json({ error });

  const code = createUniqueCode();
  const info = db
    .prepare(
      `INSERT INTO practice_links (practice_id, code, name, description, active_by_dates, start_date, end_date, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      practice.id,
      code,
      name.trim(),
      (description || '').trim(),
      activeByDates ? 1 : 0,
      activeByDates && startDate ? startDate : null,
      activeByDates && endDate ? endDate : null,
      active === false ? 0 : 1
    );

  res.status(201).json({ link: linkView(getLinkById(info.lastInsertRowid)) });
});

router.patch('/links/:linkId', requireAuth, requireRole('docente'), (req, res) => {
  const owned = ownedLinkOr404(req, res);
  if (!owned) return;

  const { name, description, activeByDates, startDate, endDate, active } = req.body || {};
  const error = validateLinkPayload({ name, activeByDates, startDate, endDate });
  if (error) return res.status(400).json({ error });

  db.prepare(
    `UPDATE practice_links
     SET name = ?, description = ?, active_by_dates = ?, start_date = ?, end_date = ?, active = ?
     WHERE id = ?`
  ).run(
    name.trim(),
    (description || '').trim(),
    activeByDates ? 1 : 0,
    activeByDates && startDate ? startDate : null,
    activeByDates && endDate ? endDate : null,
    active === false ? 0 : 1,
    owned.link.id
  );

  res.json({ link: linkView(getLinkById(owned.link.id)) });
});

router.delete('/links/:linkId', requireAuth, requireRole('docente'), (req, res) => {
  const owned = ownedLinkOr404(req, res);
  if (!owned) return;

  // Enrollments and progress for this link cascade via ON DELETE CASCADE.
  db.prepare('DELETE FROM practice_links WHERE id = ?').run(owned.link.id);
  res.json({ ok: true });
});

function csvCell(value) {
  const str = String(value ?? '');
  return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

router.get('/links/:linkId/roster', requireAuth, requireRole('docente'), (req, res) => {
  const owned = ownedLinkOr404(req, res);
  if (!owned) return;

  const exerciseCount = db
    .prepare('SELECT COUNT(*) AS c FROM exercises WHERE practice_id = ?')
    .get(owned.practice.id).c;

  const students = db
    .prepare(
      `SELECT u.id, u.display_name, u.control_number, en.enrolled_at,
              (SELECT COUNT(*) FROM progress pr WHERE pr.link_id = en.link_id AND pr.user_id = u.id AND pr.status = 'completed') AS completed_count,
              (SELECT COALESCE(SUM(pr.attempts), 0) FROM progress pr WHERE pr.link_id = en.link_id AND pr.user_id = u.id) AS total_attempts
       FROM users u
       JOIN enrollments en ON en.user_id = u.id
       WHERE en.link_id = ?
       ORDER BY u.display_name ASC`
    )
    .all(owned.link.id);

  res.json({
    link: linkView(owned.link),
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

router.get('/links/:linkId/roster/export', requireAuth, requireRole('docente'), (req, res) => {
  const owned = ownedLinkOr404(req, res);
  if (!owned) return;

  const exercises = listExercisesForPractice(owned.practice.id);
  const students = db
    .prepare(
      `SELECT u.id, u.display_name, u.control_number
       FROM users u JOIN enrollments en ON en.user_id = u.id
       WHERE en.link_id = ?
       ORDER BY u.display_name ASC`
    )
    .all(owned.link.id);

  const completedSet = new Set(
    db
      .prepare(`SELECT user_id, exercise_id FROM progress WHERE link_id = ? AND status = 'completed'`)
      .all(owned.link.id)
      .map((r) => `${r.user_id}:${r.exercise_id}`)
  );

  const header = ['No. de control', 'Nombre', ...exercises.map((e) => `${e.order_index}. ${e.title}`), '% Avance'];
  const rows = students.map((s) => {
    const marks = exercises.map((e) => (completedSet.has(`${s.id}:${e.id}`) ? 1 : 0));
    const completedCount = marks.filter((m) => m === 1).length;
    const pct = exercises.length ? Math.round((completedCount / exercises.length) * 100) : 0;
    return [s.control_number, s.display_name, ...marks, `${pct}%`];
  });

  const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="progreso-${owned.link.code}.csv"`);
  res.send(`﻿${csv}`);
});

router.get('/links/:linkId/students/:userId', requireAuth, requireRole('docente'), (req, res) => {
  const owned = ownedLinkOr404(req, res);
  if (!owned) return;

  const student = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.userId));
  if (!student) return res.status(404).json({ error: 'Alumno no encontrado.' });

  const exercises = listExercisesForPractice(owned.practice.id).map((ex) => {
    const progress = db
      .prepare('SELECT * FROM progress WHERE user_id = ? AND link_id = ? AND exercise_id = ?')
      .get(student.id, owned.link.id, ex.id);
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
