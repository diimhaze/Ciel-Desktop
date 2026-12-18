import { expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getVersion: () => '2.0.1' },
  net: { fetch: async () => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3]));
      setTimeout(() => controller.error(new Error('upstream interrupted')), 20);
    },
  })) },
}));

import { closeStreamProxy, openLoopbackHttpProxy } from './exclusiveAudio';

it('closes the client response when an upstream audio stream fails', async () => {
  const proxy = await openLoopbackHttpProxy('https://example.invalid/audio');
  try {
    const response = await fetch(proxy.url);
    await expect(response.arrayBuffer()).rejects.toThrow();
  } finally { proxy.close(); }
});

it('allows an older proxy to close without stopping a newer proxy', async () => {
  const older = await openLoopbackHttpProxy('https://example.invalid/old');
  const newer = await openLoopbackHttpProxy('https://example.invalid/new');
  try {
    older.close();
    expect((await fetch(newer.url, { method: 'HEAD' })).status).toBe(200);
  } finally { older.close(); newer.close(); closeStreamProxy(); }
});
