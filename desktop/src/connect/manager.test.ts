import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  greet: vi.fn(), browse: vi.fn(async () => []), gateways: vi.fn(async () => []),
  pair: vi.fn(), resume: vi.fn(),
}));
vi.mock('electron', () => ({ app: { getVersion: () => '2.0.1' }, powerMonitor: { on: vi.fn() }, safeStorage: {} }));
vi.mock('./discovery', () => ({ browse: mocks.browse, gateways: mocks.gateways, networkSignature: () => 'network' }));
vi.mock('./link', () => ({ greet: mocks.greet, Link: { pair: mocks.pair, resume: mocks.resume }, HandshakeError: class extends Error {} }));
import { ConnectManager } from './manager';

beforeEach(() => { vi.clearAllMocks(); });

it('closes a greeting that arrives after pairing was cancelled', async () => {
  let resolve!: (value: unknown) => void;
  mocks.greet.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
  const manager = new ConnectManager(vi.fn());
  const internals = manager as unknown as { entry: (id: string) => { found: unknown } };
  internals.entry('phone').found = { id: 'phone', name: 'Phone', host: '127.0.0.1', port: 1234 };
  const pairing = manager.pair('phone');
  manager.cancelPairing();
  const close = vi.fn();
  resolve({ socket: { close }, hello: { id: 'phone' } });
  await pairing;
  expect(close).toHaveBeenCalled();
  expect(mocks.pair).not.toHaveBeenCalled();
  expect(manager.snapshot().pairing).toBeNull();
});
