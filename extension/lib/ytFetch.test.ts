import { expect, it, vi } from 'vitest';
vi.mock('./rules', () => ({ installExtensionFetchRule: async () => {} }));
vi.mock('./ytAuth', () => ({ activeIdentity: vi.fn(), signedFetch: vi.fn(), SignedOutError: class extends Error {} }));
import { ytFetch } from './ytFetch';

it('sets a deadline on anonymous YouTube requests', async () => {
  const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetcher);
  try {
    await ytFetch({ url: 'https://www.youtube.com/api/jnn/v1/test' });
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ signal: expect.any(AbortSignal) });
  } finally { vi.unstubAllGlobals(); }
});
