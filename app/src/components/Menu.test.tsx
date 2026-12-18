// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Menu, MenuItem } from './Menu';

it('closes the menu and returns focus to its trigger on Tab', async () => {
  const anchor = document.createElement('button');
  document.body.append(anchor);
  const close = vi.fn();
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Menu anchor={anchor} label="Actions" onClose={close}>
    <MenuItem onSelect={() => {}}>Available</MenuItem>
  </Menu>));
  try {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(close).toHaveBeenCalled();
    expect(document.activeElement).toBe(anchor);
  } finally { await act(async () => root.unmount()); anchor.remove(); }
});

it('focuses the first enabled menu item', async () => {
  const anchor = document.createElement('button');
  document.body.append(anchor);
  anchor.focus();
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Menu anchor={anchor} label="Actions" onClose={vi.fn()}>
    <MenuItem disabled onSelect={() => {}}>Unavailable</MenuItem>
    <MenuItem onSelect={() => {}}>Available</MenuItem>
  </Menu>));
  try {
    expect(document.activeElement?.textContent).toBe('Available');
  } finally { await act(async () => root.unmount()); anchor.remove(); }
});
