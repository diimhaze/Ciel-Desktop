import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  send: vi.fn(), clearMirror: vi.fn(), snapshot: vi.fn(async (): Promise<unknown> => null), pause: vi.fn(), onEvent: vi.fn((_fn: (event: unknown) => void) => () => {}), load: vi.fn(async () => {}), setRepeat: vi.fn(), onState: vi.fn(), subscribe: vi.fn((_fn: (after: unknown, before: unknown) => void) => () => {}),
  state: {} as { queue: { track: unknown }[]; index: number; status: string; repeat: string },
}));
vi.mock('@/desktop', () => ({ desktop: { connect: { send: mocks.send, snapshot: mocks.snapshot, onEvent: mocks.onEvent } } }));
vi.mock('@/state/player', () => ({
  usePlayer: { getState: () => ({ ...mocks.state, setRepeat: mocks.setRepeat }), setState: mocks.onState, subscribe: mocks.subscribe },
  connectPlayer: { pause: mocks.pause, mirror: vi.fn(), clearMirror: mocks.clearMirror, restoreSettings: vi.fn(), load: mocks.load }, getPlayhead: () => ({ sec: 0 }),
  getAudio: () => null, setRemoteHooks: vi.fn(),
}));
import { askPhoneForLyrics, startConnect, takeBack, transferTo, useConnect } from './session';
beforeEach(() => { vi.clearAllMocks(); });

it('clears the published queue when the playing track cannot travel', () => {
  let changed!: (after: unknown, before: unknown) => void;
  mocks.subscribe.mockImplementationOnce((fn) => { changed = fn; return () => {}; });
  const track = { videoId: 'abcdefghijk', title: 'Song', artists: [], album: null };
  mocks.state = { queue: [{ track }], index: 0, status: 'playing', repeat: 'off' };
  useConnect.setState({ snapshot: { enabled: true, name: 'Desktop', form: 'desktop', pairing: null,
    devices: [{ id: 'phone', connected: true } as never] }, remote: null });
  const stop = startConnect();
  try {
    changed(mocks.state, { ...mocks.state, queue: [] });
    const previous = mocks.state;
    mocks.state = { ...previous, queue: [{ track: { ...track, videoId: 'disk:local' } }] };
    changed(mocks.state, previous);
    expect(mocks.send).toHaveBeenCalledWith('phone', { t: 'queue', tracks: [], index: -1 });
  } finally { stop(); }
});

it('clears the mirrored player when leaving a phone without a queue', async () => {
  mocks.state = { queue: [], index: -1, status: 'idle', repeat: 'off' };
  mocks.send.mockResolvedValue(true);
  useConnect.setState({ snapshot: { enabled: true, name: 'Desktop', form: 'desktop', pairing: null,
    devices: [{ id: 'phone', connected: true, state: { track: { id: 'abcdefghijk', title: 'Song' }, playing: true } } as never] }, remote: null });
  await transferTo('phone');
  takeBack();
  expect(mocks.clearMirror).toHaveBeenCalledOnce();
});

it('does not replace a newer event with the initial snapshot', async () => {
  let resolve!: (value: unknown) => void;
  let receive!: (event: unknown) => void;
  mocks.snapshot.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
  mocks.onEvent.mockImplementationOnce((fn) => { receive = fn; return () => {}; });
  const stop = startConnect();
  const snapshot = { enabled: true, name: 'New', form: 'desktop', pairing: null, devices: [] };
  try {
    receive({ kind: 'snapshot', snapshot });
    resolve({ ...snapshot, name: 'Old' });
    await Promise.resolve();
    expect(useConnect.getState().snapshot?.name).toBe('New');
  } finally { stop(); }
});

it('resolves concurrent lyrics requests for the same track', async () => {
  let receive!: (event: unknown) => void;
  mocks.onEvent.mockImplementationOnce((fn) => { receive = fn; return () => {}; });
  mocks.send.mockResolvedValue(true);
  useConnect.setState({ snapshot: { enabled: true, name: 'Desktop', form: 'desktop', pairing: null,
    devices: [{ id: 'phone', connected: true } as never] }, remote: null });
  const stop = startConnect();
  try {
    const track = { videoId: 'abcdefghijk', title: 'Song', artist: 'Artist', album: null, durationMs: 1000 };
    const first = askPhoneForLyrics(track);
    const second = askPhoneForLyrics(track);
    receive({ kind: 'message', from: 'phone', message: { t: 'lyrics', id: track.videoId, found: false } });
    expect(await Promise.race([Promise.all([first, second]), new Promise((r) => setTimeout(() => r('timeout'), 50))])).toEqual([null, null]);
  } finally { stop(); }
});

it('publishes updated queue metadata for an unchanged track ID', () => {
  let changed!: (after: unknown, before: unknown) => void;
  mocks.subscribe.mockImplementationOnce((fn) => { changed = fn; return () => {}; });
  mocks.onEvent.mockReturnValueOnce(() => {});
  const track = { videoId: 'abcdefghijk', title: 'Old', artists: [], album: null };
  mocks.state = { queue: [{ track }], index: 0, status: 'paused', repeat: 'off' };
  useConnect.setState({ snapshot: { enabled: true, name: 'Desktop', form: 'desktop', pairing: null,
    devices: [{ id: 'phone', name: 'Phone', connected: true } as never] }, remote: null });
  const stop = startConnect();
  try {
    changed(mocks.state, { ...mocks.state, queue: [] });
    const previous = mocks.state;
    mocks.state = { ...previous, queue: [{ track: { ...track, title: 'New' } }] };
    changed(mocks.state, previous);
    expect(mocks.send).toHaveBeenCalledWith('phone', expect.objectContaining({
      t: 'queue', tracks: [expect.objectContaining({ title: 'New' })],
    }));
  } finally { stop(); }
});

it('persists a repeat change from the serving phone through the player action', () => {
  let receive!: (event: unknown) => void;
  mocks.onEvent.mockImplementationOnce((fn) => { receive = fn; return () => {}; });
  const stop = startConnect();
  try {
    receive({ kind: 'message', from: 'phone', message: { t: 'load', tracks: [{ id: 'abcdefghijk' }], index: 0, positionMs: 0, playing: false } });
    receive({ kind: 'message', from: 'phone', message: { t: 'control', action: 'repeat', repeat: 'one' } });
    expect(mocks.setRepeat).toHaveBeenCalledWith('one');
  } finally { stop(); }
});

it('ignores controls from a phone that is not being served', () => {
  let receive!: (event: unknown) => void;
  mocks.onEvent.mockImplementationOnce((fn) => { receive = fn; return () => {}; });
  const stop = startConnect();
  try {
    mocks.pause.mockClear();
    receive({ kind: 'message', from: 'other', message: { t: 'control', action: 'pause' } });
    expect(mocks.pause).not.toHaveBeenCalled();
  } finally { stop(); }
});

it('does not pause a newer track after a delayed transfer', async () => {
  let resolve!: (value: boolean) => void;
  mocks.send.mockReturnValueOnce(new Promise<boolean>((r) => { resolve = r; }));
  const first = { videoId: 'abcdefghijk', title: 'First', artists: [], album: null };
  mocks.state = { queue: [{ track: first }], index: 0, status: 'playing', repeat: 'off' };
  useConnect.setState({ snapshot: { enabled: true, name: 'Desktop', form: 'desktop', pairing: null,
    devices: [{ id: 'phone', name: 'Phone', connected: true } as never] }, remote: null });
  const transferring = transferTo('phone');
  mocks.state = { ...mocks.state, queue: [{ track: { ...first, videoId: 'lmnopqrstuv' } }] };
  resolve(true);
  await transferring;
  expect(mocks.pause).not.toHaveBeenCalled();
  expect(useConnect.getState().remote).toBeNull();
});
