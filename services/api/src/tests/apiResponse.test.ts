import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';

describe('API Standard Response Convention', () => {
  const app = createApp();

  it('returns standard 404 error envelope when route does not exist', async () => {
    const res = await request(app).get('/api/v1/non-existent-route');
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('success', false);
    expect(res.body).toHaveProperty('error');
    expect(res.body.error).toHaveProperty('code', 'NOT_FOUND');
    expect(res.body.error).toHaveProperty('message');
    expect(res.body).toHaveProperty('timestamp');
  });

  it('serves basic API index info', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('name', 'AutoDesk DMS API');
    expect(res.body).toHaveProperty('branch', 'Sultanpur, Uttar Pradesh');
  });
});
