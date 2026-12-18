import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';

const paths = vi.hoisted(() => ({ music: '', data: '' }));
vi.mock('electron', () => ({ app: { getPath: (name: string) => name === 'music' ? paths.music : paths.data } }));
import { appRoot, ensureAppFolders } from './appPaths';

it('uses a writable app-data folder when Music is unavailable', () => {
  const root = mkdtempSync(join(tmpdir(), 'ciel-path-test-'));
  try {
    paths.music = join(root, 'not-a-directory');
    paths.data = join(root, 'data');
    writeFileSync(paths.music, 'file');
    const selected = ensureAppFolders();
    expect(selected.startsWith(paths.data)).toBe(true);
    expect(appRoot()).toBe(selected);
    expect(existsSync(join(selected, 'songs'))).toBe(true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
