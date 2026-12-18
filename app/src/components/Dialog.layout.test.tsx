// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { Dialog } from './Dialog';

it('constrains long dialogs to the viewport and permits scrolling', async () => {
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Dialog title="Long dialog" onClose={() => {}} actions={<button>Close</button>}>
    <div>{'Content '.repeat(500)}</div>
  </Dialog>));
  try {
    const card = document.querySelector('[data-ciel-dialog]')!;
    expect(card.className).toContain('max-h-');
    expect(card.className).toContain('overflow-y-auto');
  } finally { await act(async () => root.unmount()); }
});
