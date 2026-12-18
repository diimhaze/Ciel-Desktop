// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

it('starts with default preferences when storage is blocked', async () => {
  const blocked = { getItem: () => { throw new DOMException('Blocked', 'SecurityError'); } };
  vi.stubGlobal('localStorage', blocked);
  vi.stubGlobal('sessionStorage', blocked);
  const { useUi } = await import('./ui');
  expect(useUi.getState()).toMatchObject({ theme: 'dark', sidebarCollapsed: false, installBannerDismissed: false,
    fullScreenTheme: 'simple', fullScreenPanel: null });
});

it('applies appearance changes when storage writes fail', async () => {
  const blocked = { getItem: () => null, setItem: () => { throw new DOMException('Full', 'QuotaExceededError'); },
    removeItem: () => { throw new DOMException('Blocked', 'SecurityError'); } };
  vi.stubGlobal('localStorage', blocked);
  vi.stubGlobal('sessionStorage', blocked);
  const { useUi } = await import('./ui');
  useUi.getState().setTheme('light');
  useUi.getState().setSidebarCollapsed(true);
  useUi.getState().setFullScreenTheme('glassy');
  useUi.getState().setFullScreenPanel('lyrics');
  useUi.getState().setFullScreenPanel(null);
  useUi.getState().dismissInstallBanner();
  expect(useUi.getState()).toMatchObject({ theme: 'light', sidebarCollapsed: true, fullScreenTheme: 'glassy',
    fullScreenPanel: null, installBannerDismissed: true });
  expect(document.documentElement.dataset.theme).toBe('light');
});
