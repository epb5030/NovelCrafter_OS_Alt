import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import os from 'os';
import path from 'path';

let tempDbDir: string;

beforeAll(async () => {
  tempDbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opencrafter-test-access-'));
  process.env.DATABASE_DIR = tempDbDir;
  process.env.NODE_ENV = 'test';
  const { closeDatabase } = await import('../config/database');
  await closeDatabase();
});

afterAll(async () => {
  const { closeDatabase } = await import('../config/database');
  await closeDatabase();
  fs.rmSync(tempDbDir, { recursive: true, force: true });
});

describe('Host and Origin checks', () => {
  afterEach(() => { delete process.env.ALLOWED_HOSTS; });

  const get = async (headers: Record<string, string>) => {
    const { app } = await import('../index');
    return request(app).get('/api/settings').set(headers);
  };

  it('accepts same-origin and non-browser requests', async () => {
    expect((await get({ Host: 'localhost:3005' })).status).toBe(200);
    expect((await get({ Host: 'localhost:3005', Origin: 'http://localhost:3005' })).status).toBe(200);
    expect((await get({ Host: '[::1]:3005', Origin: 'http://[::1]:3005' })).status).toBe(200);
  });

  it.each(['https://evil.example', 'http://localhost:9999', 'null'])('rejects origin %s', async origin => {
    const res = await get({ Host: 'localhost:3005', Origin: origin });
    expect(res.status).toBe(403);
    expect(res.headers).not.toHaveProperty('access-control-allow-origin');
  });

  it('rejects cross-site POSTs that need no preflight', async () => {
    const { app } = await import('../index');
    const res = await request(app).post('/api/settings/clear-keys').set('Origin', 'https://evil.example');
    expect(res.status).toBe(403);
  });

  it('rejects unknown hosts unless they are listed in ALLOWED_HOSTS', async () => {
    expect((await get({ Host: 'writer.example:3005' })).status).toBe(403);
    process.env.ALLOWED_HOSTS = 'nas.local, writer.example';
    expect((await get({ Host: 'writer.example:3005', Origin: 'http://writer.example:3005' })).status).toBe(200);
    expect((await get({ Host: 'localhost:3005', Origin: 'https://writer.example' })).status).toBe(200);
    expect((await get({ Host: 'writer.example:3005', Origin: 'https://evil.example' })).status).toBe(403);
  });
});

describe('Settings API secrets', () => {
  beforeEach(async () => {
    const { app } = await import('../index');
    await request(app).post('/api/settings').send({ openai_api_key: 'test-secret', openai_model: 'model-a' });
  });
  afterEach(() => { delete process.env.GEMINI_API_KEY; });

  it('reports that a key is set without returning it', async () => {
    process.env.GEMINI_API_KEY = 'env-secret';
    const { app } = await import('../index');
    const res = await request(app).get('/api/settings');
    expect(res.text).not.toContain('test-secret');
    expect(res.text).not.toContain('env-secret');
    expect(res.body.settings).not.toHaveProperty('openai_api_key');
    expect(res.body.settings.openai_model).toBe('model-a');
    expect(res.body.configuredSecrets).toMatchObject({
      openai_api_key: true,
      gemini_api_key: true,
      anthropic_api_key: false
    });
    expect(res.body.envOverrides).toMatchObject({ gemini_api_key: true, openai_api_key: false });
  });

  it('keeps keys that are not part of an update, and removes blank ones', async () => {
    const { app } = await import('../index');
    const { AIService } = await import('../services/ai.service');
    await request(app).post('/api/settings').send({ openai_model: 'model-b' });
    expect(await AIService.getSetting('openai_api_key')).toBe('test-secret');
    await request(app).post('/api/settings').send({ openai_api_key: '' });
    expect(await AIService.getSetting('openai_api_key')).toBe('');
  });

  it('rejects unknown settings without saving anything', async () => {
    const { app } = await import('../index');
    const { AIService } = await import('../services/ai.service');
    const res = await request(app).post('/api/settings').send({ openai_model: 'model-c', envOverrides: {} });
    expect(res.status).toBe(400);
    expect(await AIService.getSetting('openai_model')).toBe('model-a');
  });
});
