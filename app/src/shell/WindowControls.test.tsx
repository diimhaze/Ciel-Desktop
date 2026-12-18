// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({
  state: vi.fn(), subscribe: vi.fn(), maximize: vi.fn(),
}));
vi.mock('@/desktop', () => ({ desktop: {
  platform: 'win32', windowControls: { minimize: vi.fn(), maximize: mock.maximize, close: vi.fn() },
  window: { state: mock.state, onStateChange: mock.subscribe },
} }));
vi.mock('@/lib/usePageTint', () => ({ useCurrentPageTint: () => null }));
import { WindowControls } from './WindowControls';

it('shows Restore while the window is maximized', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  let update: ((s: { maximized: boolean; fullscreen: boolean }) => void) | undefined;
  mock.state.mockResolvedValue({ maximized: false, fullscreen: false });
  mock.subscribe.mockImplementation((fn) => { update = fn; return () => {}; });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => { root.render(<WindowControls />); });
    expect(host.querySelector('[aria-label="Maximize"]')).not.toBeNull();
    act(() => update?.({ maximized: true, fullscreen: false }));
    expect(host.querySelector('[aria-label="Restore"]')).not.toBeNull();
    act(() => host.querySelector<HTMLButtonElement>('[aria-label="Restore"]')?.click());
    expect(mock.maximize).toHaveBeenCalled();
  } finally { act(() => root.unmount()); host.remove(); }
});
