import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import compression from 'compression';
import cors from 'cors';
import { config } from './config.js';
import { requireAuth, requireRole } from './middleware/auth.js';
import authRoutes from './auth/routes.js';
import practiceRoutes from './practices/routes.js';
import exerciseAdminRoutes from './exercises/adminRoutes.js';
import exerciseRoutes from './exercises/routes.js';

const app = express();

// Compresses the ~2.6MB Monaco editor bundle (and every other response) before
// it leaves this process. Without this, the raw bytes go out uncompressed
// regardless of what the reverse proxy in front of it is configured to do.
app.use(compression());
app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: '256kb' }));

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);
app.use('/api/practices', practiceRoutes);
app.use('/api/practices/:practiceId/exercises', requireAuth, requireRole('docente'), exerciseAdminRoutes);
app.use('/api/exercises', exerciseRoutes);

// Serves the built frontend (client/dist) when present, so a single process
// can host both the API and the app in production — no separate dev server
// (and its hundreds of unbundled module requests) needs to be exposed.
// Local development (running the Vite dev server on :5173) is unaffected:
// this only activates once `npm run build` has produced client/dist.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(path.join(clientDist, 'index.html'))) {
  app.use(
    express.static(clientDist, {
      // Vite fingerprints everything under /assets with a content hash, so it's
      // safe (and a big win on school wifi) to let browsers cache those forever.
      // index.html itself must stay revalidated: it's what references the
      // current hashes, and a stale copy would point at deleted chunk files.
      setHeaders(res, filePath) {
        if (filePath.startsWith(path.join(clientDist, 'assets') + path.sep)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );
  app.get(/^(?!\/api\/).*/, (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use((req, res) => res.status(404).json({ error: 'No encontrado.' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor.' });
});

app.listen(config.port, () => {
  console.log(`cpp-judge-server escuchando en http://localhost:${config.port} (modo de ejecución: ${config.executionMode})`);
});
