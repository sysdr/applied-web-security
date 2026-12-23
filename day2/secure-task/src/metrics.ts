import type { NextFunction, Request, Response } from 'express';
import type { ZodIssue } from 'zod';

export const REQUIRED_HEADERS = [
  'content-security-policy',
  'strict-transport-security',
  'x-content-type-options',
  'x-frame-options',
  'referrer-policy',
  'cross-origin-opener-policy',
  'cross-origin-resource-policy',
  'x-dns-prefetch-control',
] as const;

const UNTRACKED_PATHS = new Set(['/api/metrics']);
const BLOCKED_STATUSES = new Set([400, 413]);
const TIMELINE_SECONDS = 60;
const RPS_WINDOW_SECONDS = 5;
const LATENCY_SAMPLES = 1000;
const RECENT_LIMIT = 15;
// Field names come from attacker-controlled JSON keys, so tracking is bounded.
const MAX_TRACKED_FIELDS = 50;
const FIELD_NAME_LIMIT = 40;
const TOP_FIELDS = 8;

export interface RequestRecord {
  time: string;
  method: string;
  path: string;
  status: number;
  latencyMs: number;
  source: 'live' | 'demo';
}

interface RecordInput {
  method: string;
  path: string;
  status: number;
  latencyMs: number;
  demo: boolean;
  headers: Record<string, unknown>;
}

const round = (n: number, digits = 2) => Number(n.toFixed(digits));

export class MetricsStore {
  private startedAt = Date.now();
  private total = 0;
  private demo = 0;
  private blocked = 0;
  private fullySecured = 0;
  private poweredByLeaks = 0;
  private latencySum = 0;
  private latencies: number[] = [];
  private status: Record<string, number> = {};
  private headerHits: Record<string, number> = {};
  private perSecond = new Map<number, number>();
  private recent: RequestRecord[] = [];
  private validationPassed = 0;
  private validationRejected = 0;
  private issueCodes = new Map<string, number>();
  private issueFields = new Map<string, number>();

  constructor() {
    this.reset();
  }

  reset(): void {
    this.startedAt = Date.now();
    this.total = 0;
    this.demo = 0;
    this.blocked = 0;
    this.fullySecured = 0;
    this.poweredByLeaks = 0;
    this.latencySum = 0;
    this.latencies = [];
    this.status = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
    this.headerHits = Object.fromEntries(REQUIRED_HEADERS.map((h) => [h, 0]));
    this.perSecond.clear();
    this.recent = [];
    this.validationPassed = 0;
    this.validationRejected = 0;
    this.issueCodes.clear();
    this.issueFields.clear();
  }

  record(input: RecordInput): void {
    this.total++;
    if (input.demo) this.demo++;
    if (BLOCKED_STATUSES.has(input.status)) this.blocked++;

    const statusClass = `${Math.floor(input.status / 100)}xx`;
    if (statusClass in this.status) this.status[statusClass]++;

    let allPresent = true;
    for (const header of REQUIRED_HEADERS) {
      if (input.headers[header] !== undefined) this.headerHits[header]++;
      else allPresent = false;
    }
    if (allPresent) this.fullySecured++;
    if (input.headers['x-powered-by'] !== undefined) this.poweredByLeaks++;

    this.latencySum += input.latencyMs;
    this.latencies.push(input.latencyMs);
    if (this.latencies.length > LATENCY_SAMPLES) this.latencies.shift();

    const second = Math.floor(Date.now() / 1000);
    this.perSecond.set(second, (this.perSecond.get(second) ?? 0) + 1);
    for (const key of this.perSecond.keys()) {
      if (key <= second - TIMELINE_SECONDS) this.perSecond.delete(key);
    }

    this.recent.unshift({
      time: new Date().toISOString(),
      method: input.method,
      path: input.path,
      status: input.status,
      latencyMs: round(input.latencyMs),
      source: input.demo ? 'demo' : 'live',
    });
    if (this.recent.length > RECENT_LIMIT) this.recent.pop();
  }

  recordValidation(issues: readonly ZodIssue[]): void {
    if (issues.length === 0) {
      this.validationPassed++;
      return;
    }
    this.validationRejected++;
    for (const issue of issues) {
      this.issueCodes.set(issue.code, (this.issueCodes.get(issue.code) ?? 0) + 1);
      const fields = issue.code === 'unrecognized_keys' ? issue.keys : [issue.path.join('.') || '(root)'];
      for (const field of fields) this.countField(field);
    }
  }

  private countField(raw: string): void {
    let field = raw.slice(0, FIELD_NAME_LIMIT);
    if (!this.issueFields.has(field) && this.issueFields.size >= MAX_TRACKED_FIELDS) field = '(other)';
    this.issueFields.set(field, (this.issueFields.get(field) ?? 0) + 1);
  }

  snapshot() {
    const nowSecond = Math.floor(Date.now() / 1000);
    const timeline: number[] = [];
    for (let s = nowSecond - TIMELINE_SECONDS + 1; s <= nowSecond; s++) {
      timeline.push(this.perSecond.get(s) ?? 0);
    }
    // Exclude the current (partial) second so the rate is not under-reported.
    const window = timeline.slice(-RPS_WINDOW_SECONDS - 1, -1);
    const rps = window.reduce((a, b) => a + b, 0) / RPS_WINDOW_SECONDS;

    const sorted = [...this.latencies].sort((a, b) => a - b);
    const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0;
    const pct = (n: number) => (this.total ? round((n / this.total) * 100, 1) : 0);
    const validated = this.validationPassed + this.validationRejected;
    const mem = process.memoryUsage();

    return {
      generatedAt: new Date().toISOString(),
      uptimeSec: Math.floor((Date.now() - this.startedAt) / 1000),
      totalRequests: this.total,
      liveRequests: this.total - this.demo,
      demoRequests: this.demo,
      requestsPerSecond: round(rps),
      avgLatencyMs: this.total ? round(this.latencySum / this.total) : 0,
      p95LatencyMs: round(p95),
      statusCodes: { ...this.status },
      blockedRequests: this.blocked,
      securityHeaderCoverage: pct(this.fullySecured),
      headers: REQUIRED_HEADERS.map((name) => ({ name, coverage: pct(this.headerHits[name]) })),
      poweredByLeaks: this.poweredByLeaks,
      validation: {
        passed: this.validationPassed,
        rejected: this.validationRejected,
        passRate: validated ? round((this.validationPassed / validated) * 100, 1) : 0,
        issueCodes: Object.fromEntries(this.issueCodes),
        topFields: [...this.issueFields]
          .sort((a, b) => b[1] - a[1])
          .slice(0, TOP_FIELDS)
          .map(([field, count]) => ({ field, count })),
      },
      memory: { rssMb: round(mem.rss / 1048576, 1), heapUsedMb: round(mem.heapUsed / 1048576, 1) },
      timeline,
      recent: [...this.recent],
    };
  }
}

export const metrics = new MetricsStore();

export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (UNTRACKED_PATHS.has(req.path)) return next();
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    metrics.record({
      method: req.method,
      path: req.originalUrl.split('?')[0].slice(0, 80),
      status: res.statusCode,
      latencyMs: Number(process.hrtime.bigint() - start) / 1e6,
      demo: req.get('x-demo-client') === '1',
      headers: res.getHeaders() as Record<string, unknown>,
    });
  });
  next();
}
