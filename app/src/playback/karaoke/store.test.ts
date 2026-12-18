import { expect, it, vi } from 'vitest';

it('ignores non-finite vocal levels', async () => {
  const write = vi.fn();
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: write });
  try {
    const { setKaraokeLevel, useKaraoke } = await import('./store');
    setKaraokeLevel(.6);
    setKaraokeLevel(NaN);
    setKaraokeLevel(Infinity);
    expect(useKaraoke.getState().level).toBe(.6);
    expect(write).toHaveBeenCalledTimes(1);
  } finally { vi.unstubAllGlobals(); }
});

it('imports karaoke with a default level when storage is blocked', async () => {
  vi.resetModules();
  vi.stubGlobal('localStorage', { getItem: () => { throw new Error('Storage blocked'); } });
  try {
    const { useKaraoke } = await import('./store');
    expect(useKaraoke.getState().level).toBe(.2);
  } finally { vi.unstubAllGlobals(); }
});
