import { afterEach, describe, expect, it, vi } from 'vitest';
import { AddonClient } from './client';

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
