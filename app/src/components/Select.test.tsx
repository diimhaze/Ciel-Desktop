// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { Select } from './Select';

it('names the closed selector with its setting label', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<Select label="Crossfade" value={0}
    options={[{ value: 0, label: 'Off' }]} onChange={() => {}} />));
  try { expect(host.querySelector('button')?.getAttribute('aria-label')).toContain('Crossfade'); }
  finally { await act(async () => root.unmount()); host.remove(); }
});
