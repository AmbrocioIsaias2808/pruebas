import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import db from '../db.js';

export function signToken(user) {
  return jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: '30d' });
}

function verifyHeader(header) {
  const [scheme, token] = (header || '').split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  try {
    return jwt.verify(token, config.jwtSecret);
  } catch {
    return null;
  }
}

export function requireAuth(req, res, next) {
  const payload = verifyHeader(req.headers.authorization);
  if (!payload) return res.status(401).json({ error: 'Falta autenticación o el token expiró.' });

  const user = db.prepare('SELECT id, role FROM users WHERE id = ?').get(payload.sub);
  if (!user) return res.status(401).json({ error: 'Usuario no encontrado.' });

  req.userId = user.id;
  req.userRole = user.role;
  next();
}

/** Populates req.userId/req.userRole when a valid token is present, but never rejects the request. */
export function optionalAuth(req, res, next) {
  const payload = verifyHeader(req.headers.authorization);
  if (payload) {
    const user = db.prepare('SELECT id, role FROM users WHERE id = ?').get(payload.sub);
    if (user) {
      req.userId = user.id;
      req.userRole = user.role;
    }
  }
  next();
}

export function requireRole(role) {
  return (req, res, next) => {
    if (req.userRole !== role) {
      return res.status(403).json({ error: 'No tienes permiso para esta acción.' });
    }
    next();
  };
}
