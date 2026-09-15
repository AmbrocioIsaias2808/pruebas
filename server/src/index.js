import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { requireAuth, requireRole } from './middleware/auth.js';
import authRoutes from './auth/routes.js';
import practiceRoutes from './practices/routes.js';
import exerciseAdminRoutes from './exercises/adminRoutes.js';
import exerciseRoutes from './exercises/routes.js';

const app = express();

app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: '256kb' }));

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);
app.use('/api/practices', practiceRoutes);
app.use('/api/practices/:practiceId/exercises', requireAuth, requireRole('docente'), exerciseAdminRoutes);
app.use('/api/exercises', exerciseRoutes);

app.use((req, res) => res.status(404).json({ error: 'No encontrado.' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor.' });
});

app.listen(config.port, () => {
  console.log(`cpp-judge-server escuchando en http://localhost:${config.port} (modo de ejecución: ${config.executionMode})`);
});
