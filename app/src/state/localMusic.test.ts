// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
const db = vi.hoisted(() => {
  const put = vi.fn(async (_store: string, _value: unknown, _key?: string) => {});
  return { getAll: vi.fn(), put, delete: vi.fn(async () => {}), transaction: () => ({
    objectStore: (name: string) => ({ put: (value: unknown, key?: string) => put(name, value, key), delete: async () => {} }),
    done: Promise.resolve(),
  }) };
});
vi.mock('idb', () => ({ openDB: async () => db }));
import { useLocalMusic } from './localMusic';

it('keeps an import made while the library is loading', async () => {
  let resolve!: (entries: unknown[]) => void;
  db.getAll.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
  vi.stubGlobal('Audio', class {
    onloadedmetadata: (() => void) | null = null;
    onerror = null; duration = 10;
    set src(_value: string) { queueMicrotask(() => this.onloadedmetadata?.()); }
    removeAttribute() {} load() {}
  });
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const file = { name: 'Artist - Song.mp3', slice: () => ({ arrayBuffer: async () => new ArrayBuffer(0) }) } as unknown as File;
  try {
    const loading = useLocalMusic.getState().load();
    await vi.waitFor(() => expect(db.getAll).toHaveBeenCalled());
    const progress = vi.fn();
    await useLocalMusic.getState().importFiles([file], progress);
    expect(progress).toHaveBeenCalledWith({ completed: 0, total: 1, name: file.name });
    expect(progress).toHaveBeenCalledWith({ completed: 1, total: 1, name: file.name });
    expect(useLocalMusic.getState().entries[0]).not.toHaveProperty('blob');
    expect(db.put).toHaveBeenCalledWith('audio', file, expect.any(String));
    resolve([]);
    await loading;
    expect(useLocalMusic.getState().entries.map((e) => e.track.title)).toEqual(['Song']);
  } finally { create.mockRestore(); revoke.mockRestore(); vi.unstubAllGlobals(); }
});
