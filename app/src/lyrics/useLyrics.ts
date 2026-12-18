import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import { usePlayer } from '@/state/player';
import { queryClient } from '@/lib/queryClient';
import { onGranted } from './http';
import { forgetLyrics, lookupLyrics, type LyricsResult, type SourceState } from './repository';
import { useLyricsSettings } from './settings';
import type { LyricsSourceId } from './sources';
import { useDownloads } from '@/playback/downloadedStore';

/** Per track: the provider the user picked in the panel, and how each provider's search went. */
interface LyricsUi {
  picked: Record<string, LyricsSourceId>;
  states: Record<string, Partial<Record<LyricsSourceId, SourceState>>>;
  pick: (videoId: string, source: LyricsSourceId | null) => void;
}

function rememberTrack<T>(record: Record<string, T>, id: string, value: T): Record<string, T> {
  const next = { ...record };
  delete next[id];
  next[id] = value;
  const keys = Object.keys(next);
  if (keys.length > 100) delete next[keys[0]!];
  return next;
}

export const useLyricsUi = create<LyricsUi>()((set) => ({
  picked: {},
  states: {},
  pick: (videoId, source) =>
    set((s) => {
      const picked = source ? rememberTrack(s.picked, videoId, source) : { ...s.picked };
      if (!source) delete picked[videoId];
      return { picked };
    }),
}));

// A host the extension was refused for has been allowed: ask again.
onGranted(() => {
  forgetLyrics();
  void queryClient.invalidateQueries({ queryKey: ['lyrics'] });
});

function reportState(videoId: string, source: LyricsSourceId, state: SourceState) {
  useLyricsUi.setState((s) => ({ states: rememberTrack(s.states, videoId, { ...s.states[videoId], [source]: state }) }));
}

/** The playing track's lyrics, from the provider chain or the provider picked for it. */
export function useLyrics() {
  const videoId = usePlayer((s) => s.nowPlaying?.videoId ?? null);
  const title = usePlayer((s) => s.nowPlaying?.title ?? '');
  const artist = usePlayer((s) => s.nowPlaying?.artist ?? '');
  const durationSec = usePlayer((s) => s.queue[s.index]?.track.durationSec || s.nowPlaying?.durationSec || 0);
  const album = usePlayer((s) => s.queue[s.index]?.track.album?.name ?? null);
  const only = useLyricsUi((s) => (videoId ? s.picked[videoId] : undefined));
  const downloadedPath = useDownloads((s) => (videoId ? (s.downloaded[videoId] ?? null) : null));
  const order = useLyricsSettings((s) => s.order.filter((id) => !s.disabled.includes(id)).join(','));
  const preferSyllables = useLyricsSettings((s) => s.preferSyllables);

  return useQuery<LyricsResult | null>({
    queryKey: ['lyrics', videoId, title, artist, durationSec, album, only ?? null, downloadedPath, order, preferSyllables],
    enabled: !!videoId && !!title,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: false,
    queryFn: () => {
      return lookupLyrics(
        {
          videoId: videoId!,
          title,
          artist,
          durationMs: Math.round(durationSec * 1000),
          album,
        },
        { ...(only && { only }), onSource: (source, state) => reportState(videoId!, source, state) },
      );
    },
  });
}
