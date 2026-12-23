import { fileURLToPath } from 'node:url';
import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { demo } from './demo.js';
import { metrics, metricsMiddleware } from './metrics.js';
import { validate } from './middleware/validate.js';
import { CreateTaskInput, CreateTaskSchema, DemoToggleSchema, TaskIdParamsSchema } from './schemas/task.schema.js';

interface Task extends CreateTaskInput {
  id: number;
  done: boolean;
  createdAt: string;
}

const MAX_TASKS = 200;
const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));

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
  res.json({ message: 'SecureTask API (Day 2: strict Zod schemas)', dashboard: '/dashboard/' });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', uptimeSec: Math.floor(process.uptime()) });
});

app.get('/api/tasks', (req, res) => {
  res.json(tasks.slice(-20));
});

app.get('/api/tasks/:id', validate(TaskIdParamsSchema, 'params'), (req, res) => {
  const { id } = res.locals.validated as { id: number };
  const task = tasks.find((t) => t.id === id);
  if (!task) {
    res.status(404).json({ error: 'Task not found' });
    return;
  }
  res.json(task);
});

app.post('/api/tasks', validate(CreateTaskSchema), (req, res) => {
  const input = res.locals.validated as CreateTaskInput;
  const task: Task = { ...input, id: nextId++, done: false, createdAt: new Date().toISOString() };
  tasks.push(task);
  if (tasks.length > MAX_TASKS) tasks.shift();
  res.status(201).json({ message: 'Task created', data: task });
});

app.get('/api/metrics', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ ...metrics.snapshot(), tasks: tasks.length, demo: demo.status() });
});

app.post('/api/demo', validate(DemoToggleSchema), (req, res) => {
  const { enabled } = res.locals.validated as { enabled: boolean };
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
