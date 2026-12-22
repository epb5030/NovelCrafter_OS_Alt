import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';

let tempDbDir: string;
let ollama: http.Server;

beforeAll(async () => {
  tempDbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opencrafter-test-stream-'));
  process.env.DATABASE_DIR = tempDbDir;
  process.env.NODE_ENV = 'test';
  const { closeDatabase } = await import('../config/database');
  await closeDatabase();

  // Fake Ollama that streams slowly enough for an early abort to cut it off
  ollama = http.createServer(async (req, res) => {
    req.resume();
    for (const content of ['Once ', 'upon ', 'a time']) {
      await new Promise(resolve => setTimeout(resolve, 30));
      res.write(JSON.stringify({ message: { content } }) + '\n');
    }
    res.end();
  });
  await new Promise<void>(resolve => ollama.listen(0, '127.0.0.1', resolve));
});

afterAll(async () => {
  await new Promise(resolve => ollama.close(resolve));
  const { closeDatabase } = await import('../config/database');
  await closeDatabase();
  fs.rmSync(tempDbDir, { recursive: true, force: true });
});

describe('AI streaming (/api/ai/generate-stream)', () => {
  it('streams the full provider response', async () => {
    const { app } = await import('../index');
    const { port } = ollama.address() as AddressInfo;
    await request(app)
      .post('/api/settings')
      .send({ active_provider: 'ollama', ollama_url: `http://127.0.0.1:${port}` });
    const project = await request(app).post('/api/projects').send({ title: 'Stream Test' });
    const scene = await request(app)
      .post(`/api/projects/${project.body.id}/outline`)
      .send({ type: 'scene', title: 'Opening' });

    const res = await request(app)
      .post('/api/ai/generate-stream')
      .send({ sceneId: scene.body.id, action: 'continue' });

    const text = [...res.text.matchAll(/^data: (\{.*\})$/gm)].map(m => JSON.parse(m[1]).text).join('');
    expect(text).toBe('Once upon a time');
    expect(res.text).toContain('data: [DONE]');
  });
});
