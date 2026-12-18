import { expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  send: vi.fn(), pause: vi.fn(), state: {} as { queue: { track: unknown }[]; index: number; status: string; repeat: string },
}));
vi.mock('@/desktop', () => ({ desktop: { connect: { send: mocks.send } } }));
vi.mock('@/state/player', () => ({
  usePlayer: { getState: () => mocks.state },
  connectPlayer: { pause: mocks.pause, mirror: vi.fn() }, getPlayhead: () => ({ sec: 0 }),
  getAudio: () => null, setRemoteHooks: vi.fn(),
}));
import { transferTo, useConnect } from './session';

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
