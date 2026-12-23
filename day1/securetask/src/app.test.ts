import { AddressInfo } from 'net';
import request from 'supertest';
import { app, resetState } from './app';
import { demo } from './demo';

beforeEach(() => resetState());

describe('Security Headers', () => {
  it('should have helmet security headers', async () => {
    const response = await request(app).get('/');
    expect(response.headers).toHaveProperty('x-content-type-options', 'nosniff');
    expect(response.headers).toHaveProperty('x-frame-options', 'SAMEORIGIN');
    expect(response.headers).toHaveProperty('strict-transport-security');
    expect(response.headers).toHaveProperty('content-security-policy');
    expect(response.headers).not.toHaveProperty('x-powered-by');
  });

  it('serves the dashboard with a strict CSP', async () => {
    const response = await request(app).get('/dashboard/');
    expect(response.status).toBe(200);
    expect(response.text).toContain('SecureTask Security Dashboard');
    expect(response.headers['content-security-policy']).toContain("script-src 'self'");
  });
});

describe('Tasks API input validation', () => {
  it('accepts a valid task', async () => {
    const response = await request(app).post('/api/tasks').send({ title: 'Rotate API keys' });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ id: 1, title: 'Rotate API keys', done: false });
  });

  it('rejects script injection', async () => {
    const response = await request(app).post('/api/tasks').send({ title: '<script>alert(1)</script>' });
    expect(response.status).toBe(400);
  });

  it('rejects oversized payloads', async () => {
    const response = await request(app).post('/api/tasks').send({ title: 'x'.repeat(20_000) });
    expect(response.status).toBe(413);
  });

  it('returns JSON 404 for unknown routes', async () => {
    const response = await request(app).get('/api/admin');
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Not found' });
  });
});

describe('Metrics', () => {
  it('counts requests, status codes, blocked requests and header coverage', async () => {
    await request(app).get('/');
    await request(app).get('/api/tasks');
    await request(app).post('/api/tasks').send({ title: '<b>bad</b>' });
    await request(app).get('/missing').set('x-demo-client', '1');

    const { body } = await request(app).get('/api/metrics');
    expect(body.totalRequests).toBe(4);
    expect(body.demoRequests).toBe(1);
    expect(body.liveRequests).toBe(3);
    expect(body.statusCodes).toMatchObject({ '2xx': 2, '4xx': 2 });
    expect(body.blockedRequests).toBe(1);
    expect(body.securityHeaderCoverage).toBe(100);
    expect(body.poweredByLeaks).toBe(0);
    expect(body.avgLatencyMs).toBeGreaterThan(0);
    expect(body.timeline).toHaveLength(60);
    expect(body.recent).toHaveLength(4);
  });

  it('does not count metrics polling as traffic', async () => {
    await request(app).get('/api/metrics');
    const { body } = await request(app).get('/api/metrics');
    expect(body.totalRequests).toBe(0);
  });
});

describe('Demo traffic', () => {
  it('validates the toggle payload', async () => {
    const response = await request(app).post('/api/demo').send({ enabled: 'yes' });
    expect(response.status).toBe(400);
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
