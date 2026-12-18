import { expect, it, vi } from 'vitest';

it('imports karaoke with a default level when storage is blocked', async () => {
  vi.resetModules();
  vi.stubGlobal('localStorage', { getItem: () => { throw new Error('Storage blocked'); } });
  try {
    const { useKaraoke } = await import('./store');
    expect(useKaraoke.getState().level).toBe(.2);
  } finally { vi.unstubAllGlobals(); }
});
