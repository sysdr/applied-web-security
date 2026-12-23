import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app, resetState } from '../src/app.js';
import { demo } from '../src/demo.js';

beforeEach(() => resetState());

describe('Task API', () => {
  it('should accept valid task', async () => {
    const res = await request(app).post('/api/tasks').send({ title: 'Learn Security' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ id: 1, title: 'Learn Security', priority: 'medium', done: false });
  });

  it('should reject invalid task', async () => {
    const res = await request(app).post('/api/tasks').send({ title: '' });
    expect(res.status).toBe(400);
    expect(res.body.issues[0]).toMatchObject({ path: 'title', code: 'too_small' });
  });

  it('should reject extra fields', async () => {
    const res = await request(app).post('/api/tasks').send({ title: 'Valid', extra: 'bad' });
    expect(res.status).toBe(400);
    expect(res.body.issues[0].code).toBe('unrecognized_keys');
  });

  it('blocks mass assignment of privileged fields', async () => {
    const res = await request(app).post('/api/tasks').send({ title: 'Valid', isAdmin: true, id: 999 });
    expect(res.status).toBe(400);
    const list = await request(app).get('/api/tasks');
    expect(list.body).toEqual([]);
  });

  it('rejects wrong types, unknown enum values and script injection', async () => {
    const payloads = [{ title: 12345 }, { title: 'Ok', priority: 'urgent' }, { title: '<script>alert(1)</script>' }];
    for (const payload of payloads) {
      const res = await request(app).post('/api/tasks').send(payload);
      expect(res.status).toBe(400);
    }
  });

  it('trims input and only stores schema-parsed data', async () => {
    const res = await request(app).post('/api/tasks').send({ title: '  Patch deps  ', priority: 'high' });
    expect(res.status).toBe(201);
    expect(res.body.data.title).toBe('Patch deps');
  });

  it('validates route params', async () => {
    await request(app).post('/api/tasks').send({ title: 'First' });
    expect((await request(app).get('/api/tasks/1')).status).toBe(200);
    expect((await request(app).get('/api/tasks/abc')).status).toBe(400);
    expect((await request(app).get('/api/tasks/42')).status).toBe(404);
  });

  it('rejects oversized and malformed payloads', async () => {
    const big = await request(app).post('/api/tasks').send({ title: 'x'.repeat(20_000) });
    expect(big.status).toBe(413);
    const malformed = await request(app)
      .post('/api/tasks')
      .set('content-type', 'application/json')
      .send('{"title": ');
    expect(malformed.status).toBe(400);
    expect(malformed.body).toEqual({ error: 'Malformed JSON' });
  });
});

describe('Security headers and dashboard', () => {
  it('sets helmet headers and hides x-powered-by', async () => {
    const res = await request(app).get('/');
    expect(res.headers).toHaveProperty('x-content-type-options', 'nosniff');
    expect(res.headers).toHaveProperty('content-security-policy');
    expect(res.headers).not.toHaveProperty('x-powered-by');
  });

  it('serves the dashboard', async () => {
    const res = await request(app).get('/dashboard/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('SecureTask Zod Validation Dashboard');
  });
});

describe('Metrics', () => {
  it('counts traffic and Zod validation outcomes', async () => {
    await request(app).post('/api/tasks').send({ title: 'Good' });
    await request(app).post('/api/tasks').send({ title: '' });
    await request(app).post('/api/tasks').send({ title: 'Bad', isAdmin: true }).set('x-demo-client', '1');
    await request(app).get('/api/tasks');

    const { body } = await request(app).get('/api/metrics');
    expect(body.totalRequests).toBe(4);
    expect(body.demoRequests).toBe(1);
    expect(body.blockedRequests).toBe(2);
    expect(body.securityHeaderCoverage).toBe(100);
    expect(body.tasks).toBe(1);
    expect(body.validation).toMatchObject({ passed: 1, rejected: 2, passRate: 33.3 });
    expect(body.validation.issueCodes).toEqual({ too_small: 1, unrecognized_keys: 1 });
    expect(body.validation.topFields).toEqual(
      expect.arrayContaining([{ field: 'title', count: 1 }, { field: 'isAdmin', count: 1 }]),
    );
  });

  it('does not count metrics polling as traffic', async () => {
    await request(app).get('/api/metrics');
    const { body } = await request(app).get('/api/metrics');
    expect(body.totalRequests).toBe(0);
  });
});

describe('Demo traffic', () => {
  it('validates the toggle payload with Zod', async () => {
    const res = await request(app).post('/api/demo').send({ enabled: 'yes' });
    expect(res.status).toBe(400);
  });

  it('generates real traffic against a listening server', async () => {
    const server = app.listen(0);
    try {
      demo.configure((server.address() as AddressInfo).port);
      const started = await request(app).post('/api/demo').send({ enabled: true });
      expect(started.body.enabled).toBe(true);

      await new Promise((resolve) => setTimeout(resolve, 2500));

      const { body } = await request(app).get('/api/metrics');
      expect(body.demoRequests).toBeGreaterThan(0);
      expect(body.requestsPerSecond).toBeGreaterThan(0);
      expect(body.validation.passed + body.validation.rejected).toBeGreaterThan(0);
      expect(body.demo.sent).toBeGreaterThan(0);

      const stopped = await request(app).post('/api/demo').send({ enabled: false });
      expect(stopped.body.enabled).toBe(false);
    } finally {
      demo.stop();
      await new Promise((resolve) => setTimeout(resolve, 300));
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  }, 10_000);
});
