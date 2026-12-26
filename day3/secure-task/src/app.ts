import path from 'path';
import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { demo } from './demo';
import { metrics, metricsMiddleware } from './metrics';
import { errorHandler } from './middleware/errorHandler';
import { AppError } from './utils/AppError';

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

app.use(helmet());
app.use(metricsMiddleware);
app.use(express.json({ limit: '10kb' }));

app.get('/', (req, res) => {
  res.json({ message: 'SecureTask API (Day 3: global error handler)', dashboard: '/dashboard/' });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', uptimeSec: Math.floor(process.uptime()) });
});

app.get('/api/tasks', (req, res) => {
  res.json(tasks.slice(-20));
});

app.post('/api/tasks', (req: Request, res: Response, next: NextFunction) => {
  const title = req.body?.title;
  if (typeof title !== 'string' || !TITLE_PATTERN.test(title)) {
    next(new AppError('title must be 1-100 letters, numbers or basic punctuation', 400));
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

app.post('/api/demo', (req: Request, res: Response, next: NextFunction) => {
  const enabled = req.body?.enabled;
  if (typeof enabled !== 'boolean') {
    next(new AppError('enabled must be a boolean', 400));
    return;
  }
  if (enabled && !demo.start()) {
    next(new AppError('demo traffic needs a listening server', 409));
    return;
  }
  if (!enabled) demo.stop();
  res.json(demo.status());
});

app.get('/error', (req, res, next) => {
  next(new AppError('This is a test operational error', 400));
});

app.get('/crash', () => {
  throw new Error('Database connection failed!');
});

app.get('/admin', (req, res, next) => {
  next(new AppError('Unauthorized access', 403));
});

app.get('/api/db', () => {
  throw new Error('connect ECONNREFUSED 127.0.0.1:5432 password=super-secret');
});

app.use('/dashboard', express.static(PUBLIC_DIR, { index: 'dashboard.html' }));

app.use((req, _res, next) => {
  next(new AppError('Not found', 404));
});

app.use(errorHandler);
