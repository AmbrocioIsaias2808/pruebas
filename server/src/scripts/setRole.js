// Usage: npm run set-role -- correo@ejemplo.com docente
// Promotes (or demotes) an existing account. There is no self-service way
// to become a docente in the app on purpose — an admin runs this manually.
import db from '../db.js';

const [, , email, role] = process.argv;

if (!email || !['alumno', 'docente'].includes(role)) {
  console.error('Uso: npm run set-role -- correo@ejemplo.com <alumno|docente>');
  process.exit(1);
}

const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
if (!user) {
  console.error(`No existe ninguna cuenta con el correo ${email}. Regístrala primero desde la app.`);
  process.exit(1);
}

db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, user.id);
console.log(`Listo: ${user.display_name} (${user.email}) ahora tiene el rol "${role}".`);
