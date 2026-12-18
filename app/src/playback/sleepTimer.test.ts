import { expect, it, vi } from 'vitest';
vi.mock('@/state/player', () => ({ getPlayhead: vi.fn(), pauseForSleep: vi.fn(), setSleepGain: vi.fn(), setStopAfterTrack: vi.fn(), usePlayer: { getState: () => ({}) } }));
import { setCustomMinutes, setSleepFadeOut, useSleepTimer } from './sleepTimer';

it('keeps sleep controls usable when preference storage fails', () => {
  vi.stubGlobal('localStorage', { setItem: () => { throw new Error('Storage unavailable'); } });
  try {
    expect(() => setSleepFadeOut(false)).not.toThrow();
    expect(() => setCustomMinutes(35)).not.toThrow();
    expect(useSleepTimer.getState()).toMatchObject({ fadeOut: false, customMinutes: 35 });
  } finally { vi.unstubAllGlobals(); }
});
