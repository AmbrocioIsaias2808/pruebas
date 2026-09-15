import { Router } from 'express';
import bcrypt from 'bcryptjs';
import db from '../db.js';
import { signToken, requireAuth } from '../middleware/auth.js';
import { ensureProgressForUser } from '../exercises/loader.js';

const router = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post('/register', (req, res) => {
  const { email, password, displayName } = req.body || {};

  if (typeof email !== 'string' || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Correo inválido.' });
  }
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
  }
  const name = typeof displayName === 'string' && displayName.trim() ? displayName.trim() : email.split('@')[0];

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
  if (existing) {
    return res.status(409).json({ error: 'Ya existe una cuenta con ese correo.' });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const info = db
    .prepare('INSERT INTO users (email, display_name, password_hash) VALUES (?, ?, ?)')
    .run(email.toLowerCase(), name, passwordHash);

  const user = { id: info.lastInsertRowid, email: email.toLowerCase(), displayName: name };
  ensureProgressForUser(user.id);

  res.status(201).json({ token: signToken(user), user });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Correo y contraseña son requeridos.' });
  }

  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'Credenciales inválidas.' });
  }

  ensureProgressForUser(row.id);
  const user = { id: row.id, email: row.email, displayName: row.display_name };
  res.json({ token: signToken(user), user });
});

router.get('/me', requireAuth, (req, res) => {
  const row = db.prepare('SELECT id, email, display_name FROM users WHERE id = ?').get(req.userId);
  if (!row) return res.status(404).json({ error: 'Usuario no encontrado.' });
  res.json({ user: { id: row.id, email: row.email, displayName: row.display_name } });
});

export default router;
