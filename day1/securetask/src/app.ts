import path from 'path';
import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { metrics, metricsMiddleware } from './metrics';
import { demo } from './demo';

interface Task {
  id: number;
  title: string;
  done: boolean;
  createdAt: string;
}

const MAX_TASKS = 200;
const TITLE_PATTERN = /^[\p{L}\p{N} .,!?'()_-]{1,100}$/u;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const tasks: Task[] = [];
let nextId = 1;

export function resetState(): void {
  tasks.length = 0;
  nextId = 1;
  metrics.reset();
}

export const app = express();

// Apply security headers
app.use(helmet());
app.use(metricsMiddleware);
app.use(express.json({ limit: '10kb' }));

app.get('/', (req, res) => {
  res.json({ message: 'SecureTask API', dashboard: '/dashboard/' });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', uptimeSec: Math.floor(process.uptime()) });
});

app.get('/api/tasks', (req, res) => {
  res.json(tasks.slice(-20));
});

app.post('/api/tasks', (req: Request, res: Response) => {
  const title = req.body?.title;
  if (typeof title !== 'string' || !TITLE_PATTERN.test(title)) {
    res.status(400).json({ error: 'title must be 1-100 letters, numbers or basic punctuation' });
    return;
  }
  const task: Task = { id: nextId++, title, done: false, createdAt: new Date().toISOString() };
  tasks.push(task);
  if (tasks.length > MAX_TASKS) tasks.shift();
  res.status(201).json(task);
});

app.get('/api/metrics', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ ...metrics.snapshot(), tasks: tasks.length, demo: demo.status() });
});

app.post('/api/demo', (req: Request, res: Response) => {
  const enabled = req.body?.enabled;
  if (typeof enabled !== 'boolean') {
    res.status(400).json({ error: 'enabled must be a boolean' });
    return;
  }
  if (enabled && !demo.start()) {
    res.status(409).json({ error: 'demo traffic needs a listening server' });
    return;
  }
  if (!enabled) demo.stop();
  res.json(demo.status());
});

app.use('/dashboard', express.static(PUBLIC_DIR, { index: 'dashboard.html' }));

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err: Error & { type?: string }, req: Request, res: Response, _next: NextFunction) => {
  if (err.type === 'entity.too.large') {
    res.status(413).json({ error: 'Payload too large' });
    return;
  }
  if (err.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Malformed JSON' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});
