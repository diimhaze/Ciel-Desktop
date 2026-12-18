import { createHash, createPublicKey, verify } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import type { BridgeRequest } from '@ciel/shared/bridge';

const mock = vi.hoisted(() => ({ dir: '', fetch: vi.fn() }));
vi.mock('electron', () => ({
  app: { getPath: () => mock.dir, getVersion: () => 'test' },
  net: { fetch: mock.fetch },
  protocol: { handle: vi.fn() },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'keychain',
    encryptString: (value: string) => Buffer.from(value),
    decryptString: (value: Buffer) => value.toString(),
  },
}));

const hash = (value: string) => createHash('sha256').update(value).digest('base64url');
const verifySignature = (key: ReturnType<typeof createPublicKey>, message: string, signature: string) =>
  verify('sha256', Buffer.from(message), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'));

it('pairs, signs host-bound requests, and refreshes an expired token', async () => {
  mock.dir = mkdtempSync(join(tmpdir(), 'ciel-pair-contract-'));
  vi.stubGlobal('__PAIR_AUTH_URL__', 'https://addon-auth.ciel.party');
  const challenge = 'c'.repeat(43);
  let deviceKey: ReturnType<typeof createPublicKey> | null = null;
  let tokens = 0;
  let addonCalls = 0;
  const authPaths: string[] = [];
  mock.fetch.mockImplementation(async (address: string, init?: RequestInit) => {
    const url = new URL(address);
    if (url.hostname === 'addon-auth.ciel.party') {
      authPaths.push(url.pathname);
      if (url.pathname === '/v1/challenge') return Response.json({ challenge, serverTime: Date.now() });
      const body = JSON.parse(String(init?.body));
      const key = createPublicKey({ key: body.publicKey, format: 'jwk' });
      expect(verifySignature(key, 'ciel-pair-session/v1\n' + challenge, body.signature)).toBe(true);
      if (url.pathname === '/v1/pair') {
        expect(body.code).toBe('A'.repeat(25));
        deviceKey = key;
      } else {
        expect(url.pathname).toBe('/v1/session');
        expect(key.export({ format: 'jwk' })).toEqual(deviceKey?.export({ format: 'jwk' }));
      }
      return Response.json({ token: 'token-' + ++tokens, expiresAt: Date.now() + 3600000 });
    }
    expect(url.hostname).toBe('hires.ciel.party');
    const headers = new Headers(init?.headers);
    const token = headers.get('X-Ciel-Token');
    const proof = headers.get('X-Ciel-Proof');
    addonCalls++;
    if (!token || !proof) {
      return new Response(null, { status: 401, headers: { 'www-authenticate': 'Ciel error="missing"' } });
    }
    const [version, timestamp, signature] = proof.split('.');
    expect(version).toBe('v1');
    expect(Math.abs(Date.now() - Number(timestamp))).toBeLessThan(120000);
    expect(deviceKey).not.toBeNull();
    expect(verifySignature(deviceKey!, `ciel-addon-proof/v1\nhires.ciel.party\n${timestamp}\n${hash(token)}`, signature!)).toBe(true);
    expect(verifySignature(deviceKey!, `ciel-addon-proof/v1\nflaclo.ciel.party\n${timestamp}\n${hash(token)}`, signature!)).toBe(false);
    if (token === 'token-1') {
      return new Response(null, { status: 401, headers: { 'www-authenticate': 'Ciel error="expired"' } });
    }
    expect(token).toBe('token-2');
    return Response.json({ tracks: [] });
  });
  try {
    const { handleAddonRequest } = await import('./addons');
    const request = (method: string, params: object) =>
      handleAddonRequest({ id: 'test', method, params } as BridgeRequest);
    expect((await request('addon.pair', { code: 'A'.repeat(25) })).ok).toBe(true);
    const result = await request('addon.fetch', { url: 'https://hires.ciel.party/search?q=music' });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.result).toMatchObject({ status: 200, authed: true });
    expect(addonCalls).toBe(3);
    expect(authPaths).toEqual(['/v1/challenge', '/v1/pair', '/v1/challenge', '/v1/session']);
  } finally {
    vi.unstubAllGlobals();
    rmSync(mock.dir, { recursive: true, force: true });
  }
});
