import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';

const electron = vi.hoisted(() => ({
  root: '',
  handlers: new Map<string, (...args: never[]) => unknown>(),
  fetch: vi.fn(),
}));
vi.mock('electron', () => ({
  app: { getPath: () => electron.root, getVersion: () => '2.0.1' },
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
});

it('reports a failure when the installer destination cannot be opened', async () => {
  electron.root = await mkdtemp(join(tmpdir(), 'ciel-update-test-'));
  const name = process.platform === 'win32' ? 'Ciel-2.0.2-win-x64.exe'
    : process.platform === 'darwin' ? 'Ciel-2.0.2-mac-x64.dmg'
    : process.env.APPIMAGE ? 'Ciel-2.0.2-linux-x86_64.AppImage' : 'Ciel-2.0.2-linux-amd64.deb';
  electron.fetch.mockResolvedValueOnce(Response.json({
    tag_name: 'v2.0.2', html_url: 'https://example.invalid/release',
    assets: [{ name, browser_download_url: 'https://example.invalid/installer', size: 1 }],
  }));
  electron.fetch.mockImplementationOnce(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
    return new Response(new Uint8Array([1]));
  });
  serveUpdates(() => null, () => true);
  await checkForUpdate();
  await mkdir(join(electron.root, 'updates', name + '.part'), { recursive: true });
  const invoke = (name: string) => electron.handlers.get(name)!({} as never);
  invoke('ciel-update:download');
  await vi.waitFor(() => expect(invoke('ciel-update:snapshot')).toMatchObject({
    download: { state: 'failed' },
  }));
});
