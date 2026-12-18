import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { FileStorage } from './storage';

it('retries a delayed write after the destination becomes available', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ciel-storage-retry-'));
  const blocked = join(dir, 'blocked');
  writeFileSync(blocked, 'not a directory');
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.useFakeTimers();
  try {
    const file = join(blocked, 'storage.json');
    const storage = new FileStorage(file);
    await storage.set({ volume: 0.5 });
    expect(() => vi.advanceTimersByTime(250)).not.toThrow();
    rmSync(blocked);
    vi.advanceTimersByTime(2000);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ volume: 0.5 });
  } finally {
    vi.useRealTimers();
    log.mockRestore();
    rmSync(dir, { recursive: true, force: true });
  }
});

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
