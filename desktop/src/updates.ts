import { app, ipcMain, net, shell, type BrowserWindow } from 'electron';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { chmod, copyFile, rename, rm } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import { openExternally } from './windows';
import { LATEST_RELEASE_API, RELEASES_PAGE, readRelease, type AvailableUpdate, type InstallKind } from './updateRelease';

/**
 * Software updates, as the Android app does them (AppUpdateChecker): the
 * latest release of the configured Ciel repository is checked shortly after launch
 * and every few hours while the app stays open, and the page asks the user
 * (app/src/shell/UpdateDialog.tsx). The installer for this machine is
 * downloaded into the app's own folder, checked against the size and SHA-256
 * GitHub published for it, and run:
 *
 * - Windows: the NSIS installer, silently, as an update; it closes the app,
 *   installs over it and starts it again.
 * - macOS: the DMG is opened and the app quits, so the new one can be dragged
 *   over it.
 * - Linux AppImage: the file replaces the running AppImage and the app restarts.
 * - Linux .deb: handed to the system's package installer.
 */

export type UpdateDownload =
  | { state: 'idle' }
  | { state: 'downloading'; fraction: number | null }
  | { state: 'ready' }
  | { state: 'failed'; message: string };

export interface UpdateSnapshot {
  currentVersion: string;
  available: AvailableUpdate | null;
  download: UpdateDownload;
  /** What Install does here, so the dialog can say so. */
  installKind: InstallKind;
}

type FromPage = (event: { sender: Electron.WebContents; senderFrame?: Electron.WebFrameMain | null }) => boolean;

const FIRST_CHECK_DELAY_MS = 10_000;
const CHECK_TIMEOUT_MS = 15_000;
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const PROGRESS_INTERVAL_MS = 150;

const installKind: InstallKind =
  process.platform === 'win32' ? 'nsis' : process.platform === 'darwin' ? 'dmg' : process.env.APPIMAGE ? 'appimage' : 'deb';

let available: AvailableUpdate | null = null;
let download: UpdateDownload = { state: 'idle' };
let readyFile: string | null = null;
let abort: AbortController | null = null;
let checking: Promise<void> | null = null;
let push: (snapshot: UpdateSnapshot) => void = () => {};

const updatesDir = () => join(app.getPath('userData'), 'updates');

function snapshot(): UpdateSnapshot {
  return { currentVersion: app.getVersion(), available, download, installKind };
}

function setDownload(next: UpdateDownload): void {
  download = next;
  push(snapshot());
}

/** Asks GitHub for the latest release; a failed check changes nothing and the next one tries again. */
export function checkForUpdate(): Promise<void> {
  if (!LATEST_RELEASE_API) return Promise.resolve();
  checking ??= (async () => {
    try {
      const response = await net.fetch(LATEST_RELEASE_API, {
        headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
        cache: 'no-store',
        signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
      });
      // 404: the repository has no release yet.
      if (!response.ok) return;
      const next = readRelease(await response.json(), app.getVersion(), installKind, process.arch);
      if (next?.version === available?.version && next?.asset?.url === available?.asset?.url) return;
      // A newer release than the one being downloaded, or none at all any more.
      if (download.state !== 'idle') cancelDownload();
      readyFile = null;
      available = next;
      download = { state: 'idle' };
      push(snapshot());
    } catch {
      // Offline or rate-limited: try again at the next check.
    } finally {
      checking = null;
    }
  })();
  return checking;
}

/** Leftovers from an earlier session: a finished installer is only ever offered by the session that downloaded it. */
function clearUpdatesDir(): void {
  const dir = updatesDir();
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) rmSync(join(dir, name), { force: true, recursive: true });
}

async function startDownload(): Promise<void> {
  const update = available;
  const asset = update?.asset;
  if (!update || !asset || download.state === 'downloading') return;
  if (download.state === 'ready' && readyFile && existsSync(readyFile)) return;

  const controller = new AbortController();
  abort = controller;
  const dir = updatesDir();
  mkdirSync(dir, { recursive: true });
  const target = join(dir, `${randomUUID()}-${asset.name}`);
  const partial = `${target}.part`;
  setDownload({ state: 'downloading', fraction: 0 });

  try {
    const response = await net.fetch(asset.url, { signal: controller.signal, cache: 'no-store' });
    if (!response.ok || !response.body) throw new Error(`Download failed: HTTP ${response.status}`);
    const total = asset.size ?? (Number(response.headers.get('content-length')) || null);
    const hash = createHash('sha256');
    let written = 0;
    let lastReport = 0;
    const progress = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        hash.update(chunk);
        written += chunk.byteLength;
        const now = Date.now();
        if (total && now - lastReport >= PROGRESS_INTERVAL_MS) {
          lastReport = now;
          setDownload({ state: 'downloading', fraction: Math.min(written / total, 1) });
        }
        done(null, chunk);
      },
    });
    await pipeline(
      Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),
      progress,
      createWriteStream(partial),
      { signal: controller.signal },
    );
    if (asset.size !== null && written !== asset.size) throw new Error('The download is incomplete. Try again.');
    if (asset.sha256 && hash.digest('hex') !== asset.sha256) throw new Error('The download failed its SHA-256 check.');
    if (controller.signal.aborted || abort !== controller || available !== update) {
      await rm(partial, { force: true });
      return;
    }
    await rename(partial, target);
    if (controller.signal.aborted || abort !== controller || available !== update) {
      await rm(target, { force: true }).catch(() => {});
      return;
    }
    readyFile = target;
    setDownload({ state: 'ready' });
  } catch (error) {
    await rm(partial, { force: true }).catch(() => {});
    if (available !== update || abort !== controller) return;
    if (controller.signal.aborted) setDownload({ state: 'idle' });
    else setDownload({ state: 'failed', message: error instanceof Error ? error.message : 'Download failed' });
  } finally {
    if (abort === controller) abort = null;
  }
}

function cancelDownload(): void {
  abort?.abort();
  abort = null;
  if (download.state === 'downloading') setDownload({ state: 'idle' });
}

/** Runs the downloaded installer for this kind of install. Returns false if there is nothing to install. */
async function install(): Promise<boolean> {
  const file = readyFile;
  if (download.state !== 'ready' || !file || !existsSync(file)) return false;
  // A development run isn't installed anywhere: show the file instead of installing over the real app.
  if (!app.isPackaged) {
    shell.showItemInFolder(file);
    return true;
  }
  switch (installKind) {
    case 'nsis': {
      // What electron-updater passes: install silently as an update, then start the app again.
      const installer = spawn(file, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' });
      await new Promise<void>((resolve, reject) => {
        installer.once('spawn', resolve);
        installer.once('error', reject);
      });
      installer.unref();
      app.quit();
      return true;
    }
    case 'dmg': {
      const error = await shell.openPath(file);
      if (error) throw new Error(error);
      app.quit();
      return true;
    }
    case 'appimage': {
      const current = process.env.APPIMAGE;
      if (!current) return false;
      const staged = `${current}.update`;
      await copyFile(file, staged);
      await chmod(staged, 0o755);
      await rename(staged, current);
      app.relaunch({ execPath: current, args: process.argv.slice(1) });
      app.quit();
      return true;
    }
    case 'deb': {
      const error = await shell.openPath(file);
      if (error) throw new Error(error);
      return true;
    }
  }
}

/** The page's door to updates (preload.ts's `cielDesktop.updates`), and the checks themselves. */
export function serveUpdates(window: () => BrowserWindow | null, fromPage: FromPage): void {
  push = (value) => {
    const contents = window()?.webContents;
    if (contents && !contents.isDestroyed()) contents.send('ciel-update:event', value);
  };

  ipcMain.handle('ciel-update:snapshot', (event) => (fromPage(event) ? snapshot() : null));
  ipcMain.handle('ciel-update:check', async (event) => {
    if (!fromPage(event)) return null;
    await checkForUpdate();
    return snapshot();
  });
  ipcMain.handle('ciel-update:download', (event) => {
    if (fromPage(event)) void startDownload();
  });
  ipcMain.handle('ciel-update:cancel', (event) => {
    if (fromPage(event)) cancelDownload();
  });
  ipcMain.handle('ciel-update:install', async (event) => {
    if (!fromPage(event)) return false;
    try {
      return await install();
    } catch (error) {
      setDownload({ state: 'failed', message: error instanceof Error ? error.message : 'Couldn’t start the installer' });
      return false;
    }
  });
  ipcMain.handle('ciel-update:open-release', (event) => {
    if (fromPage(event) && (available?.releaseUrl || RELEASES_PAGE)) openExternally(available?.releaseUrl ?? RELEASES_PAGE);
  });

  try {
    clearUpdatesDir();
  } catch {
    // A file still held open; it's replaced by the next download.
  }
  setTimeout(() => void checkForUpdate(), FIRST_CHECK_DELAY_MS);
  setInterval(() => void checkForUpdate(), CHECK_INTERVAL_MS).unref();
}
