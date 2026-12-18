// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
vi.mock('@/state/player', () => ({ usePlayer: {} }));
vi.mock('@/state/ui', () => ({ useUi: {} }));
import { inBlockingControl } from './useKeyboardShortcuts';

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
