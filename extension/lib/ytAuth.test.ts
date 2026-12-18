import { expect, it, vi } from 'vitest';
vi.mock('./rules', () => ({ installExtensionFetchRule: async () => {} }));
import { signedFetch } from './ytAuth';

it('sets an abort deadline on signed requests', async () => {
  vi.stubGlobal('browser', { cookies: { get: async () => ({ value: 'test-cookie' }) } });
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}'));
  vi.stubGlobal('fetch', fetcher);
  try {
    await signedFetch('https://music.youtube.com/youtubei/v1/test', {}, { authUser: '0', pageId: null });
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  } finally { vi.unstubAllGlobals(); }
});
