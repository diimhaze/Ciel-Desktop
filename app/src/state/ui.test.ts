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
