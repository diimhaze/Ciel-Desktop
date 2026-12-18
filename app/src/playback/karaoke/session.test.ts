import { expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ route: vi.fn(() => new Promise(() => {})) }));
vi.mock('@/state/player', () => ({ karaokeRoute: mocks.route, usePlayer: { getState: () => ({}) } }));
vi.mock('@/playback/automix/fetchAudio', () => ({ fetchTrackAudio: vi.fn() }));
import { startKaraoke } from './session';
import { useKaraoke } from './store';

it('marks karaoke failed when its worker crashes', () => {
  let worker!: { onerror?: () => void; terminate: ReturnType<typeof vi.fn> };
  class FailedWorker {
    onerror?: () => void;
    terminate = vi.fn();
    constructor() { worker = this; }
  }
  vi.stubGlobal('Worker', FailedWorker);
  vi.useFakeTimers();
  const stop = startKaraoke();
  try {
    worker.onerror?.();
    vi.advanceTimersByTime(500);
    expect(useKaraoke.getState().status).toBe('failed');
    expect(worker.terminate).toHaveBeenCalled();
  } finally { stop(); vi.useRealTimers(); vi.unstubAllGlobals(); }
});
