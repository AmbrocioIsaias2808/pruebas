import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from '../db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXERCISES_DIR = path.join(__dirname, '..', '..', 'exercises');

let cache = null;

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

/** Loads every exercise from disk, sorted by their `order` field. Cached after first read. */
export function loadExercises() {
  if (cache) return cache;

  const slugs = fs
    .readdirSync(EXERCISES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);

  const exercises = slugs.map((slug) => {
    const dir = path.join(EXERCISES_DIR, slug);
    const meta = readJson(path.join(dir, 'meta.json'));
    const starterCode = fs.readFileSync(path.join(dir, 'starter.cpp'), 'utf8');
    const { tests } = readJson(path.join(dir, 'tests.json'));

    return {
      slug,
      order: meta.order,
      title: meta.title,
      description: meta.description,
      difficulty: meta.difficulty,
      starterCode,
      tests,
    };
  });

  exercises.sort((a, b) => a.order - b.order);
  cache = exercises;
  return exercises;
}

export function getExercise(slug) {
  return loadExercises().find((e) => e.slug === slug) || null;
}

/**
 * Makes sure a fresh or returning user has a progress row for every exercise:
 * the first exercise starts unlocked, the rest start locked. Never overwrites
 * an existing row, so completed/unlocked state is preserved across logins.
 */
export function ensureProgressForUser(userId) {
  const exercises = loadExercises();
  const insert = db.prepare(
    `INSERT OR IGNORE INTO progress (user_id, exercise_slug, status) VALUES (?, ?, ?)`
  );
  const tx = db.transaction(() => {
    exercises.forEach((ex, i) => {
      insert.run(userId, ex.slug, i === 0 ? 'unlocked' : 'locked');
    });
  });
  tx();
}

export function getProgressMap(userId) {
  const rows = db.prepare('SELECT * FROM progress WHERE user_id = ?').all(userId);
  return new Map(rows.map((r) => [r.exercise_slug, r]));
}

export function unlockNext(userId, currentSlug) {
  const exercises = loadExercises();
  const idx = exercises.findIndex((e) => e.slug === currentSlug);
  const next = exercises[idx + 1];
  if (!next) return;

  db.prepare(
    `UPDATE progress SET status = 'unlocked', updated_at = datetime('now')
     WHERE user_id = ? AND exercise_slug = ? AND status = 'locked'`
  ).run(userId, next.slug);
}
