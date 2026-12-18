import { expect, it, vi } from 'vitest';
import { spotifyText } from './spotify';

it('bounds Spotify discovery fetches', async () => {
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => new Response('bundle'));
  vi.stubGlobal('fetch', fetcher);
  try {
    expect(await spotifyText('https://open.spotify.com/')).toBe('bundle');
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  } finally { vi.unstubAllGlobals(); }
});
