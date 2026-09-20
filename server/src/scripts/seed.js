// Usage: npm run seed -- correo-del-docente@ejemplo.com
// Creates a demo "Práctica de ejemplo" owned by the given (already
// registered + promoted) docente, using the sample exercises shipped in
// server/exercises/ as seed content, and prints the shareable link.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from '../db.js';
import { createPracticeCode } from '../practices/service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXERCISES_DIR = path.join(__dirname, '..', '..', 'exercises');

const [, , email] = process.argv;
if (!email) {
  console.error('Uso: npm run seed -- correo-del-docente@ejemplo.com');
  process.exit(1);
}

const owner = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
if (!owner) {
  console.error(`No existe ninguna cuenta con el correo ${email}. Regístrala primero desde la app.`);
  process.exit(1);
}
if (owner.role !== 'docente') {
  console.error(`${email} no tiene rol "docente". Corre primero: npm run set-role -- ${email} docente`);
  process.exit(1);
}

const slugs = fs
  .readdirSync(EXERCISES_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

const code = createPracticeCode();
const insertPractice = db.prepare(
  'INSERT INTO practices (code, title, description, owner_id) VALUES (?, ?, ?, ?)'
);
const insertExercise = db.prepare(
  `INSERT INTO exercises (practice_id, order_index, title, description, difficulty, starter_code)
   VALUES (?, ?, ?, ?, ?, ?)`
);
const insertTest = db.prepare(
  'INSERT INTO tests (exercise_id, order_index, name, stdin, expected, hidden) VALUES (?, ?, ?, ?, ?, ?)'
);

const practiceId = db.transaction(() => {
  const info = insertPractice.run(
    code,
    'Práctica de ejemplo',
    'Ejercicios introductorios de C++ para probar la plataforma.',
    owner.id
  );

  slugs.forEach((slug, i) => {
    const dir = path.join(EXERCISES_DIR, slug);
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
    const starterCode = fs.readFileSync(path.join(dir, 'starter.cpp'), 'utf8');
    const { tests } = JSON.parse(fs.readFileSync(path.join(dir, 'tests.json'), 'utf8'));

    const exInfo = insertExercise.run(
      info.lastInsertRowid,
      i + 1,
      meta.title,
      meta.description,
      meta.difficulty,
      starterCode
    );
    tests.forEach((t, j) =>
      insertTest.run(exInfo.lastInsertRowid, j, t.name, t.stdin || '', t.expected, t.hidden ? 1 : 0)
    );
  });

  return info.lastInsertRowid;
})();

console.log(`Práctica creada (id=${practiceId}).`);
console.log(`Código: ${code}`);
console.log(`Comparte este enlace con tus alumnos: http://localhost:5173/p/${code}`);
