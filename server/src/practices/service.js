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

export function createPracticeCode() {
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = generateCode();
    const exists = db.prepare('SELECT 1 FROM practices WHERE code = ?').get(code);
    if (!exists) return code;
  }
  throw new Error('No se pudo generar un código único para la práctica.');
}

export function getPracticeByCode(code) {
  return db.prepare('SELECT * FROM practices WHERE code = ?').get(code.toUpperCase());
}

export function getPracticeById(id) {
  return db.prepare('SELECT * FROM practices WHERE id = ?').get(id);
}

export function listExercisesForPractice(practiceId) {
  return db
    .prepare('SELECT * FROM exercises WHERE practice_id = ? ORDER BY order_index ASC')
    .all(practiceId);
}

/**
 * Enrolls a user in a practice (idempotent) and makes sure every exercise in
 * it has a progress row: the first one unlocked, the rest locked. Existing
 * progress rows are left untouched so re-joining never resets work.
 */
export function enrollUserInPractice(userId, practiceId) {
  db.prepare(
    'INSERT OR IGNORE INTO enrollments (user_id, practice_id) VALUES (?, ?)'
  ).run(userId, practiceId);

  const exercises = listExercisesForPractice(practiceId);
  const insert = db.prepare(
    'INSERT OR IGNORE INTO progress (user_id, exercise_id, status) VALUES (?, ?, ?)'
  );
  const tx = db.transaction(() => {
    exercises.forEach((ex, i) => {
      insert.run(userId, ex.id, i === 0 ? 'unlocked' : 'locked');
    });
  });
  tx();
}

/** Re-syncs progress rows after an exercise is added/removed/reordered. */
export function syncProgressForPractice(practiceId) {
  const exercises = listExercisesForPractice(practiceId);
  const enrolledUserIds = db
    .prepare('SELECT user_id FROM enrollments WHERE practice_id = ?')
    .all(practiceId)
    .map((r) => r.user_id);

  const insert = db.prepare(
    'INSERT OR IGNORE INTO progress (user_id, exercise_id, status) VALUES (?, ?, ?)'
  );
  const tx = db.transaction(() => {
    for (const userId of enrolledUserIds) {
      exercises.forEach((ex, i) => {
        insert.run(userId, ex.id, i === 0 ? 'unlocked' : 'locked');
      });
    }
  });
  tx();
}

export function unlockNextExercise(userId, practiceId, currentExerciseId) {
  const exercises = listExercisesForPractice(practiceId);
  const idx = exercises.findIndex((e) => e.id === currentExerciseId);
  const next = exercises[idx + 1];
  if (!next) return null;

  db.prepare(
    `UPDATE progress SET status = 'unlocked', updated_at = datetime('now')
     WHERE user_id = ? AND exercise_id = ? AND status = 'locked'`
  ).run(userId, next.id);

  return next;
}
