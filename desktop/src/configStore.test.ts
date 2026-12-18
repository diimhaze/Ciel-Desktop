import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ root: '' }));
vi.mock('electron', () => ({ app: { getPath: () => state.root } }));

it('recovers from a null settings file', async () => {
  state.root = mkdtempSync(join(tmpdir(), 'ciel-config-'));
  try {
    const dir = join(state.root, 'Ciel', 'config');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'settings.json'), 'null');
    const { configGet, configSet, configFlush } = await import('./configStore');
    expect(configGet()).toEqual({});
    configSet({ theme: 'dark' });
    configFlush();
    expect(JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'))).toEqual({ theme: 'dark' });
  } finally { rmSync(state.root, { recursive: true, force: true }); }
});
