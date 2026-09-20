import { Router } from 'express';
import bcrypt from 'bcryptjs';
import db from '../db.js';
import { signToken, requireAuth } from '../middleware/auth.js';

const router = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function userView(row) {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    controlNumber: row.control_number,
    role: row.role,
  };
}

router.post('/register', (req, res) => {
  const { email, password, displayName, controlNumber } = req.body || {};

  if (typeof email !== 'string' || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Correo inválido.' });
  }
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
  }
  if (typeof controlNumber !== 'string' || !controlNumber.trim()) {
    return res.status(400).json({ error: 'El número de control es requerido.' });
  }
  if (typeof displayName !== 'string' || !displayName.trim()) {
    return res.status(400).json({ error: 'El nombre es requerido.' });
  }

  const normalizedEmail = email.toLowerCase();
  const normalizedControl = controlNumber.trim();

  if (db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail)) {
    return res.status(409).json({ error: 'Ya existe una cuenta con ese correo.' });
  }
  if (db.prepare('SELECT id FROM users WHERE control_number = ?').get(normalizedControl)) {
    return res.status(409).json({ error: 'Ya existe una cuenta con ese número de control.' });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const info = db
    .prepare(
      `INSERT INTO users (email, display_name, control_number, password_hash, role)
       VALUES (?, ?, ?, ?, 'alumno')`
    )
    .run(normalizedEmail, displayName.trim(), normalizedControl, passwordHash);

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ token: signToken(row), user: userView(row) });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Correo y contraseña son requeridos.' });
  }

  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
  if (!row || !row.password_hash || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'Credenciales inválidas.' });
  }

  res.json({ token: signToken(row), user: userView(row) });
});

router.get('/me', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId);
  if (!row) return res.status(404).json({ error: 'Usuario no encontrado.' });
  res.json({ user: userView(row) });
});

export default router;
