import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.join(__dirname, 'data', 'snapshot.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

const app = express();
app.use(express.json({ limit: '200mb' }));

function mirrorAuth(req, res, next) {
  const secret = (process.env.STORAGE_MIRROR_SECRET || '').trim();
  if (!secret) {
    return res.status(503).json({ success: false, error: 'STORAGE_MIRROR_SECRET не задан на сервере хранилища' });
  }
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (token !== secret) {
    return res.status(401).json({ success: false, error: 'Неверный или отсутствующий токен' });
  }
  next();
}

app.post('/api/import', mirrorAuth, (req, res) => {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object' || !Array.isArray(body.blocks)) {
      return res.status(400).json({ success: false, error: 'Ожидается JSON с полем blocks[]' });
    }
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(body), 'utf8');
    const rowsTotal = body.blocks.reduce((a, b) => a + (b.count || 0), 0);
    res.json({ success: true, tables: body.blocks.length, rowsTotal });
  } catch (e) {
    console.error('[import]', e);
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get('/api/data', (req, res) => {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      return res.json({
        empty: true,
        exportedAt: null,
        source: null,
        version: null,
        blocks: [],
      });
    }
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const data = JSON.parse(raw);
    res.json({
      empty: false,
      exportedAt: data.exportedAt || null,
      source: data.source || null,
      version: data.version ?? null,
      blocks: Array.isArray(data.blocks) ? data.blocks : [],
    });
  } catch (e) {
    console.error('[data]', e);
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get('/health', (_req, res) => {
  res.json({ ok: true, ts: new Date().toISOString() });
});

app.use(express.static(PUBLIC_DIR));

app.get('*', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

const PORT = parseInt(process.env.PORT || '4050', 10);
app.listen(PORT, () => {
  console.log(`Хранилище: http://localhost:${PORT}`);
});
