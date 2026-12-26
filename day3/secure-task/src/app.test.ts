import { AddressInfo } from 'net';
import request from 'supertest';
import { app, resetState } from './app';
import { demo } from './demo';

beforeEach(() => resetState());

describe('Global Error Handler', () => {
  it('should return operational error message', async () => {
    const res = await request(app).get('/error');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ status: 'error', message: 'This is a test operational error' });
  });

  it('should mask programmer errors', async () => {
    const res = await request(app).get('/crash');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ status: 'error', message: 'Internal Server Error' });
    expect(JSON.stringify(res.body)).not.toContain('Database connection failed');
    expect(JSON.stringify(res.body)).not.toMatch(/at\s+\S+/);
  });

  it('should handle custom 403 error', async () => {
    const res = await request(app).get('/admin');
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ status: 'error', message: 'Unauthorized access' });
  });

  it('masks unexpected failures that contain secrets', async () => {
    const res = await request(app).get('/api/db');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ status: 'error', message: 'Internal Server Error' });
    expect(JSON.stringify(res.body)).not.toContain('super-secret');
    expect(JSON.stringify(res.body)).not.toContain('ECONNREFUSED');
  });

  it('returns a generic 404 through the error handler', async () => {
    const res = await request(app).get('/api/missing');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ status: 'error', message: 'Not found' });
  });
});

describe('Tasks API', () => {
  it('accepts a valid task', async () => {
    const response = await request(app).post('/api/tasks').send({ title: 'Mask stack traces' });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ id: 1, title: 'Mask stack traces', done: false });
  });

  it('rejects invalid titles through the error handler', async () => {
    const response = await request(app).post('/api/tasks').send({ title: '<script>alert(1)</script>' });
    expect(response.status).toBe(400);
    expect(response.body.status).toBe('error');
  });

  it('rejects oversized and malformed payloads', async () => {
    const big = await request(app).post('/api/tasks').send({ title: 'x'.repeat(20_000) });
    expect(big.status).toBe(413);
    expect(big.body).toEqual({ status: 'error', message: 'Payload too large' });

    const malformed = await request(app)
      .post('/api/tasks')
      .set('content-type', 'application/json')
      .send('{"title": ');
    expect(malformed.status).toBe(400);
    expect(malformed.body).toEqual({ status: 'error', message: 'Malformed JSON' });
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
    expect(res.text).toContain('SecureTask Error Handling Dashboard');
  });
});

describe('Metrics', () => {
  it('counts traffic and error-handler outcomes', async () => {
    await request(app).get('/');
    await request(app).get('/error');
    await request(app).get('/crash').set('x-demo-client', '1');
    await request(app).get('/admin');
    await request(app).post('/api/tasks').send({ title: 'Good task' });

    const { body } = await request(app).get('/api/metrics');
    expect(body.totalRequests).toBe(5);
    expect(body.demoRequests).toBe(1);
    expect(body.liveRequests).toBe(4);
    expect(body.statusCodes).toMatchObject({ '2xx': 2, '4xx': 2, '5xx': 1 });
    expect(body.blockedRequests).toBe(2);
    expect(body.securityHeaderCoverage).toBe(100);
    expect(body.errors).toMatchObject({
      handled: 3,
      operational: 2,
      programmer: 1,
      masked: 1,
      leaks: 0,
    });
    expect(body.errors.statuses).toMatchObject({ '400': 1, '403': 1, '500': 1 });
    expect(body.avgLatencyMs).toBeGreaterThan(0);
    expect(body.timeline).toHaveLength(60);
    expect(body.recent).toHaveLength(5);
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
      expect(body.errors.handled).toBeGreaterThan(0);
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
