import { expect, it, vi } from 'vitest';
import { spotifyText, webPlayer } from './spotify';

it('shares concurrent web player discovery', async () => {
  const fetcher = vi.fn(async () => new Response(''));
  vi.stubGlobal('fetch', fetcher);
  vi.stubGlobal('browser', { storage: { local: { get: async () => ({}), set: async () => {} } } });
  try {
    await Promise.all([webPlayer(), webPlayer(), webPlayer()]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  } finally { vi.unstubAllGlobals(); }
});

it('bounds Spotify discovery fetches', async () => {
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => new Response('bundle'));
  vi.stubGlobal('fetch', fetcher);
  try {
    expect(await spotifyText('https://open.spotify.com/')).toBe('bundle');
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  } finally { vi.unstubAllGlobals(); }
});
