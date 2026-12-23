import { randomInt } from 'crypto';

type Scenario = { weight: number; run: (base: string) => Promise<globalThis.Response> };

const DEMO_HEADERS = { 'x-demo-client': '1' };
const JSON_HEADERS = { ...DEMO_HEADERS, 'content-type': 'application/json' };
const TICK_MS = 400;
const TITLES = [
  'Review CSP report',
  'Rotate API keys',
  'Patch dependencies',
  'Audit login flow',
  'Enable HSTS preload',
];

const postTask = (base: string, body: string) =>
  fetch(`${base}/api/tasks`, { method: 'POST', headers: JSON_HEADERS, body });

const SCENARIOS: Scenario[] = [
  { weight: 3, run: (b) => fetch(`${b}/`, { headers: DEMO_HEADERS }) },
  { weight: 3, run: (b) => fetch(`${b}/api/health`, { headers: DEMO_HEADERS }) },
  { weight: 4, run: (b) => fetch(`${b}/api/tasks`, { headers: DEMO_HEADERS }) },
  { weight: 3, run: (b) => postTask(b, JSON.stringify({ title: TITLES[randomInt(TITLES.length)] })) },
  { weight: 2, run: (b) => postTask(b, JSON.stringify({ title: '<script>alert(1)</script>' })) },
  { weight: 1, run: (b) => postTask(b, JSON.stringify({ title: 'x'.repeat(20_000) })) },
  { weight: 1, run: (b) => fetch(`${b}/api/admin`, { headers: DEMO_HEADERS }) },
  { weight: 1, run: (b) => fetch(`${b}/dashboard/`, { headers: DEMO_HEADERS }) },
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
