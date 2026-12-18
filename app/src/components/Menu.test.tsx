// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Menu, MenuItem } from './Menu';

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
