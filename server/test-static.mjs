import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();
const __dirname = '/root/github/pruebas/server/src';
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
console.log('clientDist:', clientDist, 'exists:', fs.existsSync(path.join(clientDist, 'index.html')));

if (fs.existsSync(path.join(clientDist, 'index.html'))) {
  app.use(express.static(clientDist));
  app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  console.log('static middleware registered');
}

app.use((req,res) => res.status(404).json({error:'not found'}));
app.listen(4999, () => console.log('test server on 4999'));
