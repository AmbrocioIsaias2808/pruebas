import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

const dbPath = process.env.DB_PATH || path.join(dataDir, 'app.db');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- email/password are NULL for students who joined a practice via link
    -- without setting up a full account (see auth/quickJoin.js).
    email TEXT UNIQUE,
    password_hash TEXT,
    display_name TEXT NOT NULL,
    control_number TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL DEFAULT 'alumno' CHECK (role IN ('alumno', 'docente')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS practices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS exercises (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    practice_id INTEGER NOT NULL REFERENCES practices(id) ON DELETE CASCADE,
    order_index INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    difficulty TEXT NOT NULL DEFAULT 'facil' CHECK (difficulty IN ('facil', 'media', 'dificil')),
    starter_code TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS tests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    order_index INTEGER NOT NULL,
    name TEXT NOT NULL,
    stdin TEXT NOT NULL DEFAULT '',
    expected TEXT NOT NULL DEFAULT '',
    hidden INTEGER NOT NULL DEFAULT 0
  );

  -- A practice can have several share links ("Grupo A", "Examen final", ...),
  -- each independently nameable, date-windowed and enable/disable-able. A
  -- student's enrollment (and therefore their progress) belongs to exactly
  -- one link, so different links get fully separate rosters even though they
  -- share the same exercises.
  CREATE TABLE IF NOT EXISTS practice_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    practice_id INTEGER NOT NULL REFERENCES practices(id) ON DELETE CASCADE,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    active_by_dates INTEGER NOT NULL DEFAULT 0,
    start_date TEXT,
    end_date TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS enrollments (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    link_id INTEGER NOT NULL REFERENCES practice_links(id) ON DELETE CASCADE,
    practice_id INTEGER NOT NULL REFERENCES practices(id) ON DELETE CASCADE,
    enrolled_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, link_id),
    UNIQUE (user_id, practice_id)
  );

  CREATE TABLE IF NOT EXISTS progress (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    link_id INTEGER NOT NULL REFERENCES practice_links(id) ON DELETE CASCADE,
    exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'locked' CHECK (status IN ('locked', 'unlocked', 'completed')),
    last_code TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, link_id, exercise_id)
  );

  CREATE INDEX IF NOT EXISTS idx_exercises_practice ON exercises(practice_id);
  CREATE INDEX IF NOT EXISTS idx_tests_exercise ON tests(exercise_id);
  CREATE INDEX IF NOT EXISTS idx_progress_user ON progress(user_id);
  CREATE INDEX IF NOT EXISTS idx_practice_links_practice ON practice_links(practice_id);
`);

// --- Migration: pre-existing databases created before practice_links
// existed still have the old-shape `enrollments`/`progress` tables (no
// link_id). The CREATE TABLE IF NOT EXISTS above only takes effect for a
// brand-new database, so migrate in place here. One "legacy" link per
// practice reuses that practice's old `code`, so already-shared URLs keep
// working unchanged for students already enrolled.
const enrollmentsHasLinkId = db
  .prepare("SELECT 1 FROM pragma_table_info('enrollments') WHERE name = 'link_id'")
  .get();

if (!enrollmentsHasLinkId) {
  db.pragma('foreign_keys = OFF');

  db.transaction(() => {
    const practices = db.prepare('SELECT id, code FROM practices').all();
    const insertLink = db.prepare(
      `INSERT INTO practice_links (practice_id, code, name, description, active_by_dates, active)
       VALUES (?, ?, 'Enlace original', '', 0, 1)`
    );
    const legacyLinkIdByPractice = new Map();
    for (const p of practices) {
      const info = insertLink.run(p.id, p.code);
      legacyLinkIdByPractice.set(p.id, info.lastInsertRowid);
    }

    db.exec('ALTER TABLE enrollments RENAME TO enrollments_old;');
    db.exec(`
      CREATE TABLE enrollments (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        link_id INTEGER NOT NULL REFERENCES practice_links(id) ON DELETE CASCADE,
        practice_id INTEGER NOT NULL REFERENCES practices(id) ON DELETE CASCADE,
        enrolled_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, link_id),
        UNIQUE (user_id, practice_id)
      );
    `);
    const insertEnrollment = db.prepare(
      'INSERT INTO enrollments (user_id, link_id, practice_id, enrolled_at) VALUES (?, ?, ?, ?)'
    );
    for (const e of db.prepare('SELECT * FROM enrollments_old').all()) {
      insertEnrollment.run(e.user_id, legacyLinkIdByPractice.get(e.practice_id), e.practice_id, e.enrolled_at);
    }
    db.exec('DROP TABLE enrollments_old;');

    db.exec('ALTER TABLE progress RENAME TO progress_old;');
    db.exec(`
      CREATE TABLE progress (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        link_id INTEGER NOT NULL REFERENCES practice_links(id) ON DELETE CASCADE,
        exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'locked' CHECK (status IN ('locked', 'unlocked', 'completed')),
        last_code TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        completed_at TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, link_id, exercise_id)
      );
    `);
    const insertProgress = db.prepare(
      `INSERT INTO progress (user_id, link_id, exercise_id, status, last_code, attempts, completed_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const oldProgress = db
      .prepare(
        `SELECT pr.*, e.practice_id AS practice_id
         FROM progress_old pr JOIN exercises e ON e.id = pr.exercise_id`
      )
      .all();
    for (const row of oldProgress) {
      insertProgress.run(
        row.user_id,
        legacyLinkIdByPractice.get(row.practice_id),
        row.exercise_id,
        row.status,
        row.last_code,
        row.attempts,
        row.completed_at,
        row.updated_at
      );
    }
    db.exec('DROP TABLE progress_old;');

    db.exec('CREATE INDEX IF NOT EXISTS idx_progress_link ON progress(link_id, exercise_id);');
    db.exec('CREATE INDEX IF NOT EXISTS idx_enrollments_link ON enrollments(link_id);');
  })();

  db.pragma('foreign_keys = ON');
  console.log('[cpp-judge] Base de datos migrada al nuevo esquema de enlaces (practice_links).');
}

// Safe to (re)create unconditionally here: by this point `enrollments` and
// `progress` are guaranteed to have `link_id`, whether freshly created above
// or just migrated into shape.
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_progress_link ON progress(link_id, exercise_id);
  CREATE INDEX IF NOT EXISTS idx_enrollments_link ON enrollments(link_id);
`);

export default db;
