/**
 * Development-only visual fixtures. Open /visual-audit.html with Vite.
 * No audio is played and no real account is connected.
 */
import type { DetectedExtension, YtAuthState } from '@ciel/shared/bridge';
import type { MusicItem, Shelf, Track } from '@/data/music/types';
import { queryClient } from '@/lib/queryClient';
import { feedRegions } from '@/state/feedCountries';
import { useCielAppearance } from '@/state/cielAppearance';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';

const params = new URLSearchParams(location.search);
const mode = params.get('mode');
const page = params.get('page') ?? 'home';
const pages = new Set(['home', 'explore', 'radio', 'library', 'library/albums', 'library/artists',
  'library/songs', 'library/playlists', 'library/recent', 'library/made-for-you', 'search',
  'settings', 'settings/appearance', 'settings/audio-lab']);
const theme = params.get('theme');
if (theme === 'light' || theme === 'dark') useUi.getState().setTheme(theme);
const colors = [
  ['#3557a8', '#a9c5ff', '#121e50'], ['#813c79', '#ffc6b1', '#432349'],
  ['#25695e', '#a9e6b7', '#143c3a'], ['#995127', '#ffd49b', '#582f28'],
  ['#4e5091', '#ddc5ff', '#292544'], ['#4b6e8b', '#c9e6ea', '#26394f'],
];
function cover(index: number): string {
  const [base, light, dark] = colors[index % colors.length]!;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${base}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs><path fill="url(#g)" d="M0 0h400v400H0z"/><circle cx="${110 + index * 19}" cy="155" r="105" fill="${light}" opacity=".78"/><path d="M0 315 Q100 180 210 280 T400 235 V400 H0Z" fill="${dark}" opacity=".85"/><path d="M0 350 Q120 260 240 320 T400 285" fill="none" stroke="${light}" stroke-width="3" opacity=".65"/></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
const names = ['Blue Hour', 'Rose Current', 'Glass Forest', 'Amber Light', 'Afterimage', 'Still Water'];
const artists = ['Mira Vale', 'Luna North', 'Echo Field', 'Arden Grey', 'Noa Bloom', 'Sol Harbor'];
const items: MusicItem[] = names.map((title, i) => ({
  kind: 'album', id: 'audit-album-' + i, title, subtitle: 'Album • ' + artists[i],
  artists: [{ name: artists[i]!, id: null }], album: null, thumbnail: cover(i),
  wide: false, durationSec: null, explicit: false,
}));
const tracks: Track[] = items.map((item, i) => ({
  videoId: 'audit-track-' + i, title: item.title, artists: item.artists,
  album: { name: item.title, id: item.id }, durationSec: 210 + i * 12,
  explicit: false, thumbnail: item.thumbnail, index: i + 1, plays: null,
}));
const shelves: Shelf[] = [
  { title: 'New releases', strapline: null, layout: 'square', items, seeAll: null },
  { title: 'Songs for your day', strapline: null, layout: 'tracks',
    items: items.map((item) => ({ ...item, kind: 'song' })), seeAll: null },
  { title: 'Artists to explore', strapline: null, layout: 'circle',
    items: items.map((item, i) => ({ ...item, kind: 'artist', title: artists[i]!, subtitle: 'Artist' })), seeAll: null },
];
const channel = { id: 'audit-channel', name: 'Ciel Listener', handle: null, avatarUrl: null, brand: false };
const auth: YtAuthState = {
  browserSignedIn: true, connected: true, signedIn: true,
  accounts: [{ authUser: '0', name: channel.name, email: null, avatarUrl: null, channels: [channel] }],
  active: { ...channel, authUser: '0' }, problem: null,
};
const extension = {
  info: { version: 'audit', protocol: 1, browser: 'chromium', capabilities: ['yt', 'yt.auth'] },
  bridge: {
    transport: 'external',
    call: async (method: string) => {
      if (method === 'yt.authState') return auth;
      throw new Error('This action is unavailable in the visual audit');
    },
    subscribe: () => () => {},
  },
} as unknown as DetectedExtension;

// Keep fixture queries fresh throughout a review session.
const seed = (key: readonly unknown[], data: unknown) =>
  queryClient.setQueryData(key, data, { updatedAt: Date.now() + 86_400_000 });
const regions = feedRegions([]);
seed(['extension', 'detect'], extension);
seed(['yt', 'auth'], auth);
seed(['music', 'home', regions], { pages: [{ data: shelves, next: null }], pageParams: [null] });
seed(['music', 'explore-releases', regions], shelves);
seed(['music', 'categories', regions], [{ title: 'Moods', categories: [
  { title: 'Chill', color: '#396b93', link: { browseId: 'audit-chill', params: null } },
  { title: 'Focus', color: '#735799', link: { browseId: 'audit-focus', params: null } },
  { title: 'Energy', color: '#a85240', link: { browseId: 'audit-energy', params: null } },
] }]);
for (const section of ['playlists', 'albums', 'artists', 'songs', 'recent', 'made-for-you']) {
  seed(['music', 'library', section], { pages: [{
    data: { title: section, shelves: [], grid: section === 'artists'
      ? shelves[2]!.items : items, tracks: section === 'songs' || section === 'recent' ? tracks : [] },
    next: null,
  }], pageParams: [null] });
}
seed(['music', 'radio-mixes', channel.id], { title: 'Mixes', shelves: [], grid: [], tracks: [] });
const track = tracks[0]!;
usePlayer.setState({
  queue: tracks.map((entry, i) => ({ entryId: 'audit-' + i, track: entry, tier: 'context', source: null })),
  index: 0, status: 'paused',
  nowPlaying: { videoId: track.videoId, title: track.title, artist: artists[0]!,
    artworkUrl: track.thumbnail, durationSec: track.durationSec!, streamInfo: null, stream: null },
});
useCielAppearance.setState({ welcomeComplete: mode !== 'welcome' });
useUi.setState({ fullScreenPanel: mode === 'queue' ? 'queue' : mode === 'lyrics' ? 'lyrics' : null });
history.replaceState(null, '', '/' + (pages.has(page) ? page : 'home'));
void import('@/main').then(() => {
  if (mode === 'player' || mode === 'queue' || mode === 'lyrics') {
    useUi.getState().setFullScreen(true);
  }
  if (mode === 'dialog') {
    void Promise.all([import('react'), import('react-dom/client'), import('@/components/Dialog')])
      .then(([{ createElement }, { createRoot }, { Dialog, DialogButton }]) => {
        const host = document.createElement('div');
        document.body.append(host);
        const root = createRoot(host);
        const close = () => { root.unmount(); host.remove(); };
        root.render(createElement(Dialog, {
          title: 'Remove from library?',
          description: 'This item will be removed from your library.',
          onClose: close,
          actions: [createElement(DialogButton, { key: 'cancel', onClick: close }, 'Cancel'),
            createElement(DialogButton, { key: 'remove', tone: 'destructive', onClick: close }, 'Remove')],
        }));
      });
  }
});
