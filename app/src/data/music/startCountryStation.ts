import { queryClient } from '@/lib/queryClient';
import { asEntry } from '@/playback/queue/timeline';
import { useFeedCountries } from '@/state/feedCountries';
import { usePlayer } from '@/state/player';
import { useRadioHistory } from '@/state/radioHistory';
import { toast } from '@/state/toast';
import { fetchCountryCollection, type CountryChartItem } from './countryCharts';
import { resolveCountryTrack, rotateChart } from './countryRadio';

/** Play the selected chart entry, then fill the queue in that country's chart order. */
export async function startCountryStation(country: string, chart: CountryChartItem): Promise<void> {
  const [first, items] = await Promise.all([
    resolveCountryTrack(chart, country),
    queryClient.fetchQuery({
      queryKey: ['music', 'country-collection', country, 'songs'],
      queryFn: ({ signal }) => fetchCountryCollection(country, 'songs', signal),
      staleTime: 10 * 60_000,
    }),
  ]);
  const selected = useFeedCountries.getState().countries;
  if (selected.length && !selected.includes(country)) return;
  if (!first) throw new Error('No playable match for this chart entry');
  const id = 'country-radio:' + country + ':' + crypto.randomUUID();
  const source = { title: 'Radio · ' + country, type: 'radio' as const, id };
  usePlayer.getState().playTracks([first], 0, source);
  useRadioHistory.getState().record({
    type: 'country', id: 'country:' + country + ':' + chart.id, country, chart,
    title: chart.title, artist: chart.artist, artwork: chart.artwork,
  });

  void fillCountryQueue(country, chart, items, first.videoId, source);
}

async function fillCountryQueue(
  country: string, chart: CountryChartItem, items: CountryChartItem[], firstId: string,
  source: { title: string; type: 'radio'; id: string },
): Promise<void> {
  const { id } = source;
  const remaining = rotateChart(items, chart).slice(1);
  const seen = new Set([firstId]);
  const stillPlaying = () => {
    const state = usePlayer.getState();
    const regions = useFeedCountries.getState().countries;
    return (!regions.length || regions.includes(country)) && state.queue[state.index]?.source?.id === id;
  };
  const fill = async (items: CountryChartItem[]) => {
    const failed: CountryChartItem[] = [];
    // Resolve a few at a time. Stop requests as soon as the listener leaves the station.
    for (let i = 0; i < items.length && stillPlaying(); i += 3) {
      const batch = items.slice(i, i + 3);
      const matches = await Promise.all(batch.map((item) =>
      resolveCountryTrack(item, country).catch(() => null)));
      if (!stillPlaying()) return;
      const entries = matches.flatMap((track, index) => {
        if (!track) { failed.push(batch[index]!); return []; }
        if (seen.has(track.videoId)) return [];
        seen.add(track.videoId);
        return [asEntry(track, 'context', source)];
      });
      if (entries.length) usePlayer.setState((state) => ({ queue: [...state.queue, ...entries] }));
    }
    if (failed.length && stillPlaying()) {
      toast(`Couldn’t find ${failed.length} country radio song(s)`, {
        label: 'Retry', run: () => { if (stillPlaying()) void fill(failed); },
      }, 10000);
    }
  };
  await fill(remaining);
}
