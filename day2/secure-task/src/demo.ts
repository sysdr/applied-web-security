import { randomInt } from 'node:crypto';

type Scenario = { weight: number; run: (base: string) => Promise<globalThis.Response> };

const DEMO_HEADERS = { 'x-demo-client': '1' };
const JSON_HEADERS = { ...DEMO_HEADERS, 'content-type': 'application/json' };
const TICK_MS = 400;
const TITLES = ['Learn Security', 'Rotate API keys', 'Patch dependencies', 'Audit login flow', 'Review Zod schemas'];
const PRIORITIES = ['low', 'medium', 'high'];

const pick = <T>(items: readonly T[]): T => items[randomInt(items.length)];
const get = (base: string, path: string) => fetch(`${base}${path}`, { headers: DEMO_HEADERS });
const postTask = (base: string, body: unknown) =>
  fetch(`${base}/api/tasks`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

// Mix of valid traffic and the attacks a strict Zod schema is meant to stop.
const SCENARIOS: Scenario[] = [
  { weight: 2, run: (b) => get(b, '/') },
  { weight: 2, run: (b) => get(b, '/api/health') },
  { weight: 3, run: (b) => get(b, '/api/tasks') },
  { weight: 2, run: (b) => get(b, `/api/tasks/${randomInt(1, 10)}`) },
  { weight: 1, run: (b) => get(b, '/api/tasks/abc') },
  { weight: 5, run: (b) => postTask(b, { title: pick(TITLES), priority: pick(PRIORITIES) }) },
  { weight: 2, run: (b) => postTask(b, { title: '' }) },
  { weight: 2, run: (b) => postTask(b, { title: 'Promote me', isAdmin: true, role: 'admin' }) },
  { weight: 2, run: (b) => postTask(b, { title: 12345 }) },
  { weight: 1, run: (b) => postTask(b, { title: 'Ship it', priority: 'urgent' }) },
  { weight: 2, run: (b) => postTask(b, { title: '<script>alert(1)</script>' }) },
  { weight: 1, run: (b) => postTask(b, { title: 'x'.repeat(20_000) }) },
  { weight: 1, run: (b) => postTask(b, '{"title": ') },
  { weight: 1, run: (b) => get(b, '/api/admin') },
];
const TOTAL_WEIGHT = SCENARIOS.reduce((sum, s) => sum + s.weight, 0);

function pickScenario(): Scenario {
  let roll = randomInt(TOTAL_WEIGHT);
  for (const scenario of SCENARIOS) {
    if (roll < scenario.weight) return scenario;
    roll -= scenario.weight;
  }
  return SCENARIOS[0];
}

export class DemoTraffic {
  private timer: NodeJS.Timeout | null = null;
  private baseUrl: string | null = null;
  private sent = 0;
  private failed = 0;

  configure(port: number): void {
    this.baseUrl = `http://127.0.0.1:${port}`;
  }

  isAvailable(): boolean {
    return this.baseUrl !== null;
  }

  start(): boolean {
    if (!this.baseUrl) return false;
    if (!this.timer) {
      this.timer = setInterval(() => this.tick(), TICK_MS);
      this.timer.unref();
    }
    return true;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  status() {
    return { enabled: this.timer !== null, available: this.isAvailable(), sent: this.sent, failed: this.failed };
  }

  private tick(): void {
    const base = this.baseUrl;
    if (!base) return;
    const burst = randomInt(1, 5);
    for (let i = 0; i < burst; i++) {
      this.sent++;
      pickScenario()
        .run(base)
        .then((res) => res.arrayBuffer())
        .catch(() => {
          this.failed++;
        });
    }
  }
}

export const demo = new DemoTraffic();
