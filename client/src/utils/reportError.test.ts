import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportError } from './reportError';

afterEach(() => vi.unstubAllGlobals());

describe('reportError', () => {
  it('sends the error and the page, once per message and at most 5 times', () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    window.history.pushState({}, '', '/s/north/book?service=s1');

    reportError(new Error('First'), 'render');
    reportError(new Error('First'), 'render');
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('/api/client-errors');
    expect(init.credentials).toBe('omit');
    expect(JSON.parse(init.body)).toMatchObject({
      message: 'First',
      path: '/s/north/book',
      kind: 'render',
    });

    for (let i = 0; i < 10; i++) reportError(`Other ${i}`);
    expect(fetch).toHaveBeenCalledTimes(5);
  });
});
