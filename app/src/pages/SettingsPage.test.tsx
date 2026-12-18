// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockOpenExternal, mockDesktop } = vi.hoisted(() => {
  const openExternal = vi.fn();
  const desktop = {
    platform: 'win32',
    openExternal: (...args: unknown[]) => openExternal(...args),
  };
  return { mockOpenExternal: openExternal, mockDesktop: desktop };
});

vi.mock('@/desktop', () => ({
  desktop: mockDesktop,
}));

vi.mock('@/addons/store', () => ({
  ensureAddonsLoaded: vi.fn().mockResolvedValue(undefined),
  useAddons: (selector: (s: { sources: unknown[]; loaded: boolean }) => unknown) =>
    selector({ sources: [], loaded: true }),
}));

vi.mock('@/party/useParty', () => ({
  useParty: () => ({ code: null }),
}));

import SettingsPage from './SettingsPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  mockOpenExternal.mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

describe('SettingsPage footer', () => {
  it('credits haze and hides the footer during search', () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    act(() => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>
            <SettingsPage />
          </MemoryRouter>
        </QueryClientProvider>,
      );
    });

    const footer = host.querySelector('footer');
    expect(footer).not.toBeNull();
    expect(footer!.textContent).toContain('Ciel · by haze');
    expect(footer!.querySelector('a[href="https://github.com/diimhaze/Ciel-Desktop"]')?.textContent).toBe('Ciel');
    expect(footer!.querySelector('a[href="https://github.com/diimhaze"]')?.textContent).toBe('haze');
    act(() => {
      footer!.querySelector<HTMLAnchorElement>('a[href="https://github.com/diimhaze/Ciel-Desktop"]')!.click();
      footer!.querySelector<HTMLAnchorElement>('a[href="https://github.com/diimhaze"]')!.click();
    });
    expect(mockOpenExternal).toHaveBeenNthCalledWith(1, 'https://github.com/diimhaze/Ciel-Desktop');
    expect(mockOpenExternal).toHaveBeenNthCalledWith(2, 'https://github.com/diimhaze');

    const input = host.querySelector('input[aria-label="Search settings"]') as HTMLInputElement;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, 'downloads');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(host.querySelector('footer')).toBeNull();
  });
});

describe('SettingsPage sections', () => {
  it('labels the general settings group separately from accounts', () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    act(() => root.render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter><SettingsPage /></MemoryRouter>
      </QueryClientProvider>,
    ));
    const headings = [...host.querySelectorAll('h2')].map((h) => h.textContent);
    expect(headings).toContain('Accounts');
    expect(headings).toContain('General');
  });
});
