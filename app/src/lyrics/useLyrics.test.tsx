import { renderToString } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  player: { nowPlaying: { videoId: 'abcdefghijk', title: 'Song', artist: 'Artist', durationSec: 0 },
    index: 0, queue: [{ track: { durationSec: 0, album: null as { name: string } | null } }] },
}));
vi.mock('@tanstack/react-query', async (original) => ({ ...await original<typeof import('@tanstack/react-query')>(), useQuery: mocks.query }));
vi.mock('@/state/player', () => ({ usePlayer: (select: (s: typeof mocks.player) => unknown) => select(mocks.player) }));
import { useLyrics } from './useLyrics';

it('changes the lyrics query when duration or album arrives', () => {
  function Probe() { useLyrics(); return null; }
  renderToString(<Probe />);
  const first = mocks.query.mock.lastCall?.[0]?.queryKey;
  mocks.player.queue[0]!.track = { durationSec: 180, album: { name: 'Album' } };
  renderToString(<Probe />);
  const second = mocks.query.mock.lastCall?.[0]?.queryKey;
  expect(second).not.toEqual(first);
  expect(second).toContain(180);
  expect(second).toContain('Album');
});
