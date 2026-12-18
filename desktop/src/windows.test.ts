import { describe, expect, it, vi } from 'vitest';

const ELECTRON_UA = vi.hoisted(
  () =>
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Ciel/1.10.0 Chrome/156.0.8078.109 Electron/45.5.0 Safari/537.36',
);
let nextId = 1;
const showMessageBox = vi.hoisted(() => vi.fn(async () => ({ response: 1 })));
vi.mock('electron', () => ({
  BrowserWindow: class {
    userAgent: string | null = null;
    webContents = {
      id: nextId++,
      setUserAgent: (userAgent: string) => (this.userAgent = userAgent),
      setWindowOpenHandler: () => {},
      on: () => {},
    };
    on() {}
    isDestroyed() {
      return false;
    }
    loadURL() {
      return Promise.resolve();
    }
  },
  app: { userAgentFallback: ELECTRON_UA },
  dialog: { showMessageBox },
  session: { defaultSession: {} },
  shell: {},
}));
const { openBrowserWindow, loadBrowserUrl } = await import('./windows');
const userAgentOf = (url: string) => (openBrowserWindow(url) as unknown as { userAgent: string | null }).userAgent;

describe('openBrowserWindow', () => {
  it('offers recovery when sign-in navigation fails', async () => {
    const win = { isDestroyed: () => false, close: vi.fn(), loadURL: async () => { throw new Error('offline'); } };
    await loadBrowserUrl(win as never, 'https://discord.com/login');
    expect(showMessageBox).toHaveBeenCalled();
  });
  it("gives Google's sign-in Electron's own user agent", () => {
    expect(userAgentOf('https://accounts.google.com/ServiceLogin?continue=https://music.youtube.com/')).toBe(ELECTRON_UA);
  });

  it("leaves other sign-ins on the app's Chrome user agent", () => {
    expect(userAgentOf('https://accounts.spotify.com/login')).toBeNull();
    expect(userAgentOf('https://discord.com/login')).toBeNull();
  });
});
