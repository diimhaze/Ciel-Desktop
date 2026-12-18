import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CountryChartItem } from './countryCharts';
import type { Track } from './types';

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(), chart: vi.fn(), play: vi.fn(), record: vi.fn(),
  toast: vi.fn(),
  countries: ['US'] as string[],
  state: { index: 0, queue: [] as { track: Track; source: { id: string } }[] },
}));
vi.mock('@/lib/queryClient', () => ({ queryClient: { fetchQuery: mocks.chart } }));
vi.mock('@/state/feedCountries', () => ({ useFeedCountries: { getState: () => ({ countries: mocks.countries }) } }));
vi.mock('@/state/radioHistory', () => ({ useRadioHistory: { getState: () => ({ record: mocks.record }) } }));
vi.mock('@/state/toast', () => ({ toast: mocks.toast }));
vi.mock('@/state/player', () => ({ usePlayer: {
  getState: () => ({ ...mocks.state, playTracks: mocks.play }),
  setState: (fn: (state: typeof mocks.state) => Partial<typeof mocks.state>) => Object.assign(mocks.state, fn(mocks.state)),
} }));
vi.mock('./countryRadio', async (original) => ({
  ...await original<typeof import('./countryRadio')>(), resolveCountryTrack: mocks.resolve,
}));
import { startCountryStation } from './startCountryStation';

const chart = (id: string): CountryChartItem => ({ id, title: id, artist: 'Artist', artwork: '', genres: [] });
const track = (id: string): Track => ({ videoId: id, title: id, artists: [{ id: null, name: 'Artist' }],
  album: null, durationSec: null, explicit: false, thumbnail: null, index: null, plays: null });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.countries = ['US'];
  mocks.state = { index: 0, queue: [] };
  mocks.chart.mockResolvedValue([chart('a'), chart('b'), chart('c')]);
  mocks.resolve.mockImplementation(async (item: CountryChartItem) => track(item.id));
  mocks.play.mockImplementation((tracks: Track[], _index: number, source: { id: string }) => {
    mocks.state.queue = [{ track: tracks[0]!, source }];
  });
});

describe('starting country radio', () => {
  it('offers a retry when some chart searches fail', async () => {
    mocks.resolve.mockImplementation(async (item: CountryChartItem) => {
      if (item.id === 'b') throw new Error('offline');
      return track(item.id);
    });
    await startCountryStation('US', chart('a'));
    await vi.waitFor(() => expect(mocks.toast).toHaveBeenCalled());
    const action = mocks.toast.mock.calls[0]?.[1] as { run: () => void };
    mocks.resolve.mockImplementation(async (item: CountryChartItem) => track(item.id));
    action.run();
    await vi.waitFor(() => expect(mocks.state.queue.map((entry) => entry.track.videoId)).toContain('b'));
  });
  it('queues only the chosen country in chart order, starting with the selected song', async () => {
    await startCountryStation('US', chart('b'));
    await vi.waitFor(() => expect(mocks.state.queue.map((entry) => entry.track.videoId)).toEqual(['b', 'c', 'a']));
    expect(mocks.resolve.mock.calls.every((call) => call[1] === 'US')).toBe(true);
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ type: 'country', country: 'US' }));
  });
  it('does not start a station after its country is deselected', async () => {
    mocks.countries = ['GB'];
    await startCountryStation('US', chart('b'));
    expect(mocks.play).not.toHaveBeenCalled();
  });
  it('stops adding songs when playback moves elsewhere', async () => {
    await startCountryStation('US', chart('a'));
    mocks.state.queue = [];
    await Promise.resolve();
    expect(mocks.state.queue).toHaveLength(0);
  });
});
