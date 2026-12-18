import { expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  send: vi.fn(), pause: vi.fn(), onEvent: vi.fn(), state: {} as { queue: { track: unknown }[]; index: number; status: string; repeat: string },
}));
vi.mock('@/desktop', () => ({ desktop: { connect: { send: mocks.send, snapshot: async () => null, onEvent: mocks.onEvent } } }));
vi.mock('@/state/player', () => ({
  usePlayer: { getState: () => mocks.state, subscribe: () => () => {} },
  connectPlayer: { pause: mocks.pause, mirror: vi.fn() }, getPlayhead: () => ({ sec: 0 }),
  getAudio: () => null, setRemoteHooks: vi.fn(),
}));
import { startConnect, transferTo, useConnect } from './session';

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
