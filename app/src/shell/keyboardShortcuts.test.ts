// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
const mocks = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock('react-router', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('@/state/player', () => ({ usePlayer: { getState: () => ({}) } }));
vi.mock('@/state/ui', () => ({ useUi: {} }));
import { inBlockingControl, useKeyboardShortcuts } from './useKeyboardShortcuts';

it('does not navigate to search while a modal is open', async () => {
  const root = createRoot(document.createElement('div'));
  function Probe() { useKeyboardShortcuts(); return null; }
  const modal = document.createElement('div');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  document.body.append(modal);
  await act(async () => { root.render(createElement(Probe)); });
  try {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true }));
    expect(mocks.navigate).not.toHaveBeenCalled();
  } finally { await act(async () => root.unmount()); modal.remove(); }
});

it('treats a regular modal dialog as a blocking control', () => {
  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  const button = document.createElement('button');
  dialog.append(button);
  document.body.append(dialog);
  try { expect(inBlockingControl(button)).toBe(true); }
  finally { dialog.remove(); }
});
