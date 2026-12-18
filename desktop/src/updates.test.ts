import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';

const electron = vi.hoisted(() => ({
  root: '',
  handlers: new Map<string, (...args: never[]) => unknown>(),
  fetch: vi.fn(),
  beforeRename: null as null | (() => Promise<void>),
  afterRename: null as null | (() => void),
  afterPartialRemoved: null as null | (() => void),
  failDestination: null as null | string,
  spawn: vi.fn(),
  quit: vi.fn(),
}));
vi.mock('node:child_process', () => ({ spawn: electron.spawn }));
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>();
  return {
    ...fs,
    createWriteStream: (...args: Parameters<typeof fs.createWriteStream>) =>
      fs.createWriteStream(electron.failDestination ?? args[0], args[1]),
  };
});
vi.mock('node:fs/promises', async (original) => {
  const fs = await original<typeof import('node:fs/promises')>();
  return {
    ...fs,
    rename: async (...args: Parameters<typeof fs.rename>) => {
      await electron.beforeRename?.();
      await fs.rename(...args);
      electron.afterRename?.();
    },
    rm: async (...args: Parameters<typeof fs.rm>) => {
      await fs.rm(...args);
      if (String(args[0]).endsWith('.part')) electron.afterPartialRemoved?.();
    },
  };
});
vi.mock('electron', () => ({
  app: { getPath: () => electron.root, getVersion: () => '2.0.1', isPackaged: true, quit: electron.quit },
  ipcMain: { handle: (name: string, handler: (...args: never[]) => unknown) => electron.handlers.set(name, handler) },
  net: { fetch: electron.fetch },
  shell: {},
}));
vi.mock('./windows', () => ({ openExternally: vi.fn() }));

import { checkForUpdate, serveUpdates } from './updates';

afterEach(async () => {
  if (electron.root) await rm(electron.root, { recursive: true, force: true });
  electron.handlers.clear();
  electron.fetch.mockReset();
  electron.spawn.mockReset();
  electron.quit.mockReset();
  electron.beforeRename = null;
  electron.afterRename = null;
  electron.afterPartialRemoved = null;
  electron.failDestination = null;
});

it('bounds update checks so a stalled request cannot block later checks', async () => {
  electron.fetch.mockRejectedValue(new Error('offline'));
  await checkForUpdate();
  await checkForUpdate();
  expect(electron.fetch).toHaveBeenCalledTimes(2);
  expect(electron.fetch.mock.calls[0]?.[1]).toEqual(expect.objectContaining({ signal: expect.any(AbortSignal) }));
});

it.skipIf(process.platform !== 'win32')('keeps the app open if the installer cannot start', async () => {
  electron.root = await mkdtemp(join(tmpdir(), 'ciel-update-launch-'));
  const name = 'Ciel-2.0.2-win-x64.exe';
  electron.fetch.mockResolvedValueOnce(Response.json({
    tag_name: 'v2.0.2', html_url: 'https://example.invalid/release',
    assets: [{ name, browser_download_url: 'https://example.invalid/installer', size: 1, digest: 'sha256:' + createHash('sha256').update(new Uint8Array([1])).digest('hex') }],
  }));
  electron.fetch.mockResolvedValueOnce(new Response(new Uint8Array([1])));
  const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
  electron.spawn.mockReturnValue(child);
  serveUpdates(() => null, () => true);
  await checkForUpdate();
  const invoke = (key: string) => electron.handlers.get('ciel-update:' + key)!({} as never);
  invoke('download');
  await vi.waitFor(() => expect(invoke('snapshot')).toMatchObject({ download: { state: 'ready' } }));
  const installing = invoke('install');
  child.emit('error', new Error('Access denied'));
  expect(await installing).toBe(false);
  expect(electron.quit).not.toHaveBeenCalled();
  expect(invoke('snapshot')).toMatchObject({ download: { state: 'failed' } });
});

it('does not offer an installer cancelled during publication', async () => {
  electron.root = await mkdtemp(join(tmpdir(), 'ciel-update-cancel-'));
  const name = process.platform === 'win32' ? 'Ciel-2.0.2-win-x64.exe'
    : process.platform === 'darwin' ? 'Ciel-2.0.2-mac-x64.dmg'
    : process.env.APPIMAGE ? 'Ciel-2.0.2-linux-x86_64.AppImage' : 'Ciel-2.0.2-linux-amd64.deb';
  electron.fetch.mockResolvedValueOnce(Response.json({
    tag_name: 'v2.0.2', html_url: 'https://example.invalid/release',
    assets: [{ name, browser_download_url: 'https://example.invalid/installer', size: 1, digest: 'sha256:' + createHash('sha256').update(new Uint8Array([1])).digest('hex') }],
  }));
  electron.fetch.mockResolvedValueOnce(new Response(new Uint8Array([1])));
  let entered!: () => void;
  let release!: () => void;
  let completed!: () => void;
  const atRename = new Promise<void>((resolve) => { entered = resolve; });
  const renamed = new Promise<void>((resolve) => { completed = resolve; });
  electron.beforeRename = () => {
    entered();
    return new Promise<void>((resolve) => { release = resolve; });
  };
  electron.afterRename = completed;
  serveUpdates(() => null, () => true);
  await checkForUpdate();
  const invoke = (key: string) => electron.handlers.get('ciel-update:' + key)!({} as never);
  invoke('download');
  await atRename;
  invoke('cancel');
  release();
  await renamed;
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(invoke('snapshot')).toMatchObject({ download: { state: 'idle' } });
});

it('does not remove a retry when the cancelled download finishes late', async () => {
  electron.root = await mkdtemp(join(tmpdir(), 'ciel-update-retry-'));
  const name = process.platform === 'win32' ? 'Ciel-2.0.2-win-x64.exe'
    : process.platform === 'darwin' ? 'Ciel-2.0.2-mac-x64.dmg'
    : process.env.APPIMAGE ? 'Ciel-2.0.2-linux-x86_64.AppImage' : 'Ciel-2.0.2-linux-amd64.deb';
  electron.fetch.mockResolvedValueOnce(Response.json({
    tag_name: 'v2.0.2', html_url: 'https://example.invalid/release',
    assets: [{ name, browser_download_url: 'https://example.invalid/installer', size: 1, digest: 'sha256:' + createHash('sha256').update(new Uint8Array([1])).digest('hex') }],
  }));
  let rejectFirst!: (error: Error) => void;
  electron.fetch.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectFirst = reject; }));
  electron.fetch.mockResolvedValueOnce(new Response(new Uint8Array([1])));
  let releaseRename!: () => void;
  let renameEntered!: () => void;
  const entered = new Promise<void>((resolve) => { renameEntered = resolve; });
  electron.beforeRename = () => {
    renameEntered();
    return new Promise<void>((resolve) => { releaseRename = resolve; });
  };
  let partialRemoved!: () => void;
  const removed = new Promise<void>((resolve) => { partialRemoved = resolve; });
  electron.afterPartialRemoved = partialRemoved;
  serveUpdates(() => null, () => true);
  await checkForUpdate();
  const invoke = (key: string) => electron.handlers.get('ciel-update:' + key)!({} as never);
  invoke('download');
  invoke('cancel');
  invoke('download');
  await entered;
  rejectFirst(new Error('cancelled'));
  await removed;
  releaseRename();
  await vi.waitFor(() => expect(invoke('snapshot')).toMatchObject({ download: { state: 'ready' } }));
});

it('reports a failure when the installer destination cannot be opened', async () => {
  electron.root = await mkdtemp(join(tmpdir(), 'ciel-update-test-'));
  const name = process.platform === 'win32' ? 'Ciel-2.0.2-win-x64.exe'
    : process.platform === 'darwin' ? 'Ciel-2.0.2-mac-x64.dmg'
    : process.env.APPIMAGE ? 'Ciel-2.0.2-linux-x86_64.AppImage' : 'Ciel-2.0.2-linux-amd64.deb';
  electron.fetch.mockResolvedValueOnce(Response.json({
    tag_name: 'v2.0.2', html_url: 'https://example.invalid/release',
    assets: [{ name, browser_download_url: 'https://example.invalid/installer', size: 1, digest: 'sha256:' + createHash('sha256').update(new Uint8Array([1])).digest('hex') }],
  }));
  electron.fetch.mockImplementationOnce(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
    return new Response(new Uint8Array([1]));
  });
  serveUpdates(() => null, () => true);
  await checkForUpdate();
  electron.failDestination = join(electron.root, 'updates', name + '.part');
  await mkdir(electron.failDestination, { recursive: true });
  const invoke = (name: string) => electron.handlers.get(name)!({} as never);
  invoke('ciel-update:download');
  await vi.waitFor(() => expect(invoke('ciel-update:snapshot')).toMatchObject({
    download: { state: 'failed' },
  }));
});
