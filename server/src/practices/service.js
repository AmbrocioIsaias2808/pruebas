import crypto from 'node:crypto';
import db from '../db.js';

// Unambiguous alphabet: no 0/O/1/I, easy to read aloud or copy from a slide.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateCode(length = 6) {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return code;
}

function codeTaken(code) {
  return (
    db.prepare('SELECT 1 FROM practices WHERE code = ?').get(code) ||
    db.prepare('SELECT 1 FROM practice_links WHERE code = ?').get(code)
  );
}

export function createUniqueCode() {
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = generateCode();
    if (!codeTaken(code)) return code;
  }
  throw new Error('No se pudo generar un código único.');
}

// practices.code is a leftover NOT NULL UNIQUE column from before share links
// were split out into practice_links; the app no longer reads it, but every
// new row still needs a value, so it reuses the same generator.
export const createPracticeCode = createUniqueCode;

export function getPracticeById(id) {
  return db.prepare('SELECT * FROM practices WHERE id = ?').get(id);
}

export function listExercisesForPractice(practiceId) {
  return db.prepare('SELECT * FROM exercises WHERE practice_id = ? ORDER BY order_index ASC').all(practiceId);
}

export function getLinkByCode(code) {
  return db.prepare('SELECT * FROM practice_links WHERE code = ?').get(code.toUpperCase());
}

export function getLinkById(id) {
  return db.prepare('SELECT * FROM practice_links WHERE id = ?').get(Number(id));
}

export function listLinksForPractice(practiceId) {
  return db
    .prepare('SELECT * FROM practice_links WHERE practice_id = ? ORDER BY created_at DESC')
    .all(practiceId);
}

/** Whether a link currently accepts joins / exercise access. */
export function isLinkOpen(link) {
  if (!link.active) return false;
  if (!link.active_by_dates) return true;
  const now = Date.now();
  if (link.start_date && now < new Date(link.start_date).getTime()) return false;
  if (link.end_date && now > new Date(link.end_date).getTime()) return false;
  return true;
}

/** Human-readable reason a closed link is closed, or null if it's open. */
export function linkStatusMessage(link) {
  if (!link.active) return 'Este enlace fue desactivado por el docente.';
  if (link.active_by_dates) {
    const now = Date.now();
    if (link.start_date && now < new Date(link.start_date).getTime()) {
      return `Este enlace estará disponible a partir del ${link.start_date}.`;
    }
    if (link.end_date && now > new Date(link.end_date).getTime()) {
      return `Este enlace cerró el ${link.end_date}.`;
    }
  }
  return null;
}

export function getEnrollment(userId, practiceId) {
  return db.prepare('SELECT * FROM enrollments WHERE user_id = ? AND practice_id = ?').get(userId, practiceId);
}

/**
 * Enrolls a user in a specific link (idempotent) and makes sure every
 * exercise in the practice has a progress row scoped to *that link*: the
 * first one unlocked, the rest locked. A user can only ever hold one
 * enrollment per practice (UNIQUE(user_id, practice_id)) — callers must
 * check getEnrollment() themselves before calling this for a different link.
 */
export function enrollUserInLink(userId, link) {
  db.prepare('INSERT OR IGNORE INTO enrollments (user_id, link_id, practice_id) VALUES (?, ?, ?)').run(
    userId,
    link.id,
    link.practice_id
  );

  const exercises = listExercisesForPractice(link.practice_id);
  const insert = db.prepare(
    'INSERT OR IGNORE INTO progress (user_id, link_id, exercise_id, status) VALUES (?, ?, ?, ?)'
  );
  db.transaction(() => {
    exercises.forEach((ex, i) => {
      insert.run(userId, link.id, ex.id, i === 0 ? 'unlocked' : 'locked');
    });
  })();
}

/** Re-syncs progress rows (per link) after an exercise is added/removed/reordered. */
export function syncProgressForPractice(practiceId) {
  const exercises = listExercisesForPractice(practiceId);
  const enrollments = db
    .prepare('SELECT user_id, link_id FROM enrollments WHERE practice_id = ?')
    .all(practiceId);

  const insert = db.prepare(
    'INSERT OR IGNORE INTO progress (user_id, link_id, exercise_id, status) VALUES (?, ?, ?, ?)'
  );
  db.transaction(() => {
    for (const { user_id, link_id } of enrollments) {
      exercises.forEach((ex, i) => {
        insert.run(user_id, link_id, ex.id, i === 0 ? 'unlocked' : 'locked');
      });
    }
  })();
}

export function unlockNextExercise(userId, linkId, practiceId, currentExerciseId) {
  const exercises = listExercisesForPractice(practiceId);
  const idx = exercises.findIndex((e) => e.id === currentExerciseId);
  const next = exercises[idx + 1];
  if (!next) return null;

  db.prepare(
    `UPDATE progress SET status = 'unlocked', updated_at = datetime('now')
     WHERE user_id = ? AND link_id = ? AND exercise_id = ? AND status = 'locked'`
  ).run(userId, linkId, next.id);

  return next;
}
