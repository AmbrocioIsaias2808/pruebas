import db from '../db.js';

export class QuickJoinError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * Finds or creates a password-less "alumno" account identified by control
 * number, for the shared-practice-link join flow. Refuses to hand out a
 * session for a control number that already belongs to a real, password
 * protected account — that person needs to log in instead.
 */
export function findOrCreateQuickUser({ controlNumber, displayName }) {
  if (typeof controlNumber !== 'string' || !controlNumber.trim()) {
    throw new QuickJoinError(400, 'El número de control es requerido.');
  }
  if (typeof displayName !== 'string' || !displayName.trim()) {
    throw new QuickJoinError(400, 'El nombre es requerido.');
  }

  const normalizedControl = controlNumber.trim();
  const name = displayName.trim();
  let row = db.prepare('SELECT * FROM users WHERE control_number = ?').get(normalizedControl);

  if (row && row.password_hash) {
    throw new QuickJoinError(
      409,
      'Ese número de control ya tiene una cuenta con contraseña. Inicia sesión en vez de unirte de nuevo.'
    );
  }

  if (!row) {
    const info = db
      .prepare(`INSERT INTO users (display_name, control_number, role) VALUES (?, ?, 'alumno')`)
      .run(name, normalizedControl);
    row = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  } else if (row.display_name !== name) {
    db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(name, row.id);
    row = db.prepare('SELECT * FROM users WHERE id = ?').get(row.id);
  }

  return row;
}
