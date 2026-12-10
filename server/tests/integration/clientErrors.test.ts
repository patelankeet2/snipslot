import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { logger } from '../../src/utils/logger';

const app = createApp();
afterEach(() => vi.restoreAllMocks());

describe('client error reports', () => {
  it('logs a crash without anything that points to the person', async () => {
    const warn = vi.spyOn(logger, 'warn');
    const res = await request(app).post('/api/client-errors').send({
      message: 'Cannot read name of undefined for aroha@example.com',
      stack: 'at BookPage (book.tsx:10)\nAuthorization: Bearer abc.def',
      path: '/s/north/book?service=s1&email=aroha@example.com',
      kind: 'render',
      userId: 'should be dropped',
    });

    expect(res.status).toBe(204);
    expect(warn).toHaveBeenCalledTimes(1);
    const [line, meta] = warn.mock.calls[0] as unknown as [string, Record<string, string>];
    expect(line).toBe('Client render: Cannot read name of undefined for [email]');
    expect(meta.path).toBe('/s/north/book');
    expect(meta.stack).toContain('Bearer [token]');
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/aroha|should be dropped/);
  });

  it('takes out session tokens and long numbers', async () => {
    const warn = vi.spyOn(logger, 'warn');
    await request(app)
      .post('/api/client-errors')
      .send({ message: 'Bad token eyJhbGc.eyJzdWIi.c2lnbg for 021 555 1234' });
    expect(warn.mock.calls[0][0]).toBe('Client error: Bad token [token] for [number]');
  });

  it('refuses an empty or oversized report', async () => {
    expect((await request(app).post('/api/client-errors').send({ message: '' })).status).toBe(400);
    const long = { message: 'x'.repeat(501) };
    expect((await request(app).post('/api/client-errors').send(long)).status).toBe(400);
  });
});
