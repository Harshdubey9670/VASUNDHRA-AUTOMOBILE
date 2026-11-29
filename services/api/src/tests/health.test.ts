import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';

describe('Health Endpoints', () => {
  const app = createApp();

  it('GET /health/live returns 200 with service liveness status', async () => {
    const res = await request(app).get('/health/live');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(typeof res.body.data.uptimeSeconds).toBe('number');
  });

  it('GET /health returns full health check information', async () => {
    const res = await request(app).get('/health');
    // Status will be 200 if connected or 503 if disconnected without crashing
    expect([200, 503]).toContain(res.status);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('service');
    expect(res.body.data).toHaveProperty('version');
    expect(res.body.data.checks).toHaveProperty('database');
    expect(res.body.data.checks).toHaveProperty('storage');
  });

  it('GET /api/v1/health mirrors the /health endpoint under the API prefix', async () => {
    const res = await request(app).get('/api/v1/health');
    expect([200, 503]).toContain(res.status);
    expect(res.body.success).toBe(true);
  });
});
