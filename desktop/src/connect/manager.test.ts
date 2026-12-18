import { beforeEach, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const mocks = vi.hoisted(() => ({
  greet: vi.fn(), browse: vi.fn(async () => []), gateways: vi.fn(async () => []),
  pair: vi.fn(), resume: vi.fn(),
}));
vi.mock('electron', () => ({ app: { getVersion: () => '2.0.1' }, powerMonitor: { on: vi.fn() }, safeStorage: {} }));
vi.mock('./discovery', () => ({ browse: mocks.browse, gateways: mocks.gateways, networkSignature: () => 'network' }));
vi.mock('./link', () => ({ greet: mocks.greet, Link: { pair: mocks.pair, resume: mocks.resume }, HandshakeError: class extends Error {} }));
import { ConnectManager } from './manager';

beforeEach(() => { vi.clearAllMocks(); });

it('clears remote add-ons when a device disconnects', () => {
  const manager = new ConnectManager(vi.fn());
  const internals = manager as unknown as {
    attach: (id: string, link: unknown, found: unknown) => void;
    onMessage: (id: string, message: unknown) => void;
  };
  let disconnect!: () => void;
  const link = { send: vi.fn(), onClosed: (fn: () => void) => { disconnect = fn; } };
  internals.attach('phone', link, { id: 'phone' });
  internals.onMessage('phone', { t: 'addons', addons: [{ id: 'remote' }] });
  disconnect();
  expect(manager.snapshot().devices[0]?.addons).toBeNull();
});

it('keeps Connect settings unchanged when persistence fails', () => {
  const manager = new ConnectManager(vi.fn());
  const internals = manager as unknown as { file: () => string };
  const dir = mkdtempSync(join(tmpdir(), 'ciel-connect-'));
  internals.file = () => join(dir, 'missing', '..', 'invalid', 'file');
  // A file cannot also be a parent directory.
  writeFileSync(join(dir, 'invalid'), 'blocked');
  try {
    manager.set({ enabled: false });
    expect(manager.enabled).toBe(true);
    expect(manager.snapshot().storageError).toBeTruthy();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it('recovers from invalid stored Connect shapes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ciel-connect-'));
  const file = join(dir, 'connect.json');
  const manager = new ConnectManager(vi.fn());
  const internals = manager as unknown as { file: () => string; load: () => void; phones: unknown[] };
  internals.file = () => file;
  try {
    writeFileSync(file, 'null');
    internals.load();
    expect(manager.own().id).toBeTruthy();
    writeFileSync(file, JSON.stringify({ deviceId: 'desktop', phones: { sealed: false, data: '{"bad":true}' } }));
    internals.load();
    expect(internals.phones).toEqual([]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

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

it('does not dial candidates discovered after Connect is turned off', async () => {
  let resolve!: (value: unknown) => void;
  mocks.browse.mockReturnValueOnce(new Promise((r) => { resolve = r; }) as never);
  const manager = new ConnectManager(vi.fn());
  const internals = manager as unknown as { scan: () => Promise<void>; stored: { enabled: boolean }; halt: () => void };
  const scan = internals.scan();
  internals.stored.enabled = false;
  internals.halt();
  resolve([{ id: 'phone', host: '127.0.0.1', port: 1234, via: 'mdns' }]);
  await scan;
  expect(mocks.greet).not.toHaveBeenCalled();
});

it('periodically discovers unpaired phones even when no devices are paired', async () => {
  vi.useFakeTimers();
  const manager = new ConnectManager(vi.fn());
  const internals = manager as unknown as { run: () => void; halt: () => void };
  try {
    internals.run();
    await vi.advanceTimersByTimeAsync(12_001);
    expect(mocks.browse).toHaveBeenCalledTimes(2);
  } finally { internals.halt(); vi.useRealTimers(); }
});

it('does not attach a device forgotten while its session is resuming', async () => {
  let resolve!: (value: unknown) => void;
  const close = vi.fn();
  mocks.greet.mockResolvedValueOnce({ hello: { id: 'phone', name: 'Phone', known: true }, socket: { close: vi.fn() } });
  mocks.resume.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
  const manager = new ConnectManager(vi.fn());
  const internals = manager as unknown as {
    phones: unknown[]; savePhones: () => void; consider: (candidate: unknown, seen: Set<string>) => Promise<void>;
  };
  internals.phones = [{ id: 'phone', key: 'a2V5' }];
  internals.savePhones = vi.fn();
  const dialing = internals.consider({ id: 'phone', host: '127.0.0.1', port: 1234, via: 'mdns' }, new Set());
  await Promise.resolve();
  manager.forget('phone');
  resolve({ close });
  await dialing;
  expect(close).toHaveBeenCalled();
  expect(manager.snapshot().devices.some((d) => d.connected)).toBe(false);
});
