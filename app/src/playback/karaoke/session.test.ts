import { expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ route: vi.fn(() => new Promise<unknown>(() => {})), deck: 1, post: vi.fn() }));
vi.mock('@/state/player', () => ({ karaokeRoute: mocks.route, usePlayer: { getState: () => ({ deck: mocks.deck, queue: [], index: -1 }) } }));
vi.mock('@/playback/automix/fetchAudio', () => ({ fetchTrackAudio: vi.fn() }));
import { startKaraoke } from './session';
import { useKaraoke } from './store';

it('does not attach a route returned for an obsolete deck', async () => {
  vi.useFakeTimers();
  let resolve!: (route: unknown) => void;
  const oldDeck = { setInsert: vi.fn() }, newDeck = { setInsert: vi.fn() };
  const ctx = { currentTime: 0, sampleRate: 44100, audioWorklet: { addModule: async () => {} } };
  const audio = Object.assign(new EventTarget(), { currentTime: 0 });
  mocks.deck = 1;
  mocks.route.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
  mocks.route.mockResolvedValueOnce({ ctx, deck: newDeck, audio });
  vi.stubGlobal('Worker', class { terminate() {} });
  vi.stubGlobal('AudioWorkletNode', class { port = { postMessage: mocks.post }; disconnect() {} });
  const stop = startKaraoke();
  try {
    mocks.deck = 2;
    resolve({ ctx, deck: oldDeck, audio });
    await vi.advanceTimersByTimeAsync(1);
    expect(oldDeck.setInsert).not.toHaveBeenCalledWith(expect.anything());
    expect(newDeck.setInsert).toHaveBeenCalled();
  } finally { stop(); vi.useRealTimers(); vi.unstubAllGlobals(); }
});

it('removes listeners from the previous deck when karaoke reattaches', async () => {
  vi.useFakeTimers();
  const first = Object.assign(new EventTarget(), { currentTime: 0 });
  const second = Object.assign(new EventTarget(), { currentTime: 0 });
  const ctx = { currentTime: 0, sampleRate: 44100, audioWorklet: { addModule: async () => {} } };
  const deck = { setInsert: vi.fn() };
  mocks.deck = 1;
  mocks.route.mockResolvedValueOnce({ ctx, deck, audio: first }).mockResolvedValueOnce({ ctx, deck, audio: second });
  vi.stubGlobal('Worker', class { terminate() {} });
  vi.stubGlobal('AudioWorkletNode', class { port = { postMessage: mocks.post }; disconnect() {} });
  const stop = startKaraoke();
  try {
    await vi.advanceTimersByTimeAsync(1);
    mocks.deck = 2;
    await vi.advanceTimersByTimeAsync(250);
    mocks.post.mockClear();
    first.dispatchEvent(new Event('play'));
    expect(mocks.post).not.toHaveBeenCalled();
    second.dispatchEvent(new Event('play'));
    expect(mocks.post).toHaveBeenCalled();
  } finally { stop(); vi.useRealTimers(); vi.unstubAllGlobals(); }
});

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
