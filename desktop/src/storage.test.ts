import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { FileStorage } from './storage';

it.each(['null', '[]', '42', '"text"'])('recovers from a non-object storage root %s', async (root) => {
  const dir = mkdtempSync(join(tmpdir(), 'ciel-storage-'));
  try {
    const file = join(dir, 'storage.json');
    writeFileSync(file, root);
    const storage = new FileStorage(file);
    expect(await storage.get()).toEqual({});
    await storage.set({ volume: 0.5 });
    storage.flush();
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ volume: 0.5 });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
