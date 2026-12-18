import { afterEach, describe, expect, it, vi } from 'vitest';
import { AddonClient, retryAfterMs } from './client';

const bridge = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/extension/bridge', () => ({ getBridge: () => bridge }));
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe('AddonClient', () => {
  it('clears auth when a refreshed manifest no longer requires it', async () => {
    vi.useFakeTimers();
    bridge.call
      .mockResolvedValueOnce({ status: 200, headers: {}, body: JSON.stringify({ id: 'test', resources: ['search'], cielAuth: true }) })
      .mockResolvedValueOnce({ status: 200, headers: {}, body: JSON.stringify({ id: 'test', resources: ['search'], cielAuth: false }) })
      .mockResolvedValueOnce({ status: 200, headers: {}, body: '{}' });
    const client = new AddonClient('https://addon.example');
    await client.manifest();
    vi.advanceTimersByTime(11 * 60_000);
    await client.manifest();
    await client.fetchDocument('https://addon.example/test.json');
    expect(bridge.call.mock.calls[2]?.[1]).toMatchObject({ auth: false });
  });
});

it('parses Retry-After seconds and HTTP dates', () => {
  const now = Date.parse('Mon, 01 Jan 2024 00:00:00 GMT');
  expect(retryAfterMs('3', now)).toBe(3000);
  expect(retryAfterMs('Mon, 01 Jan 2024 00:00:05 GMT', now)).toBe(5000);
  expect(retryAfterMs('invalid', now)).toBeNull();
  expect(retryAfterMs('Mon, 01 Jan 2024 00:00:00 GMT', now)).toBeNull();
});

it('cancels shared requests only after the last caller aborts', async () => {
  let wireSignal: AbortSignal | undefined;
  bridge.call.mockImplementation((method: string, _params: unknown, options: { signal: AbortSignal }) => {
    if (method === 'addon.cancel') return Promise.resolve({});
    wireSignal = options.signal;
    return new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason)));
  });
  const first = new AbortController();
  const second = new AbortController();
  const client = new AddonClient('https://addon.example');
  const a = client.manifest(first.signal).catch(() => null);
  const b = client.manifest(second.signal).catch(() => null);
  first.abort();
  await a;
  expect(wireSignal?.aborted).toBe(false);
  second.abort();
  await b;
  expect(wireSignal?.aborted).toBe(true);
});
