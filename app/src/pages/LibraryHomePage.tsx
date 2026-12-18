import { useEffect } from 'react';
import { Album, ChevronRight, Clock3, Download, FolderOpen, ListMusic, Music2, Radio, Users } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';
import { CircleLockup, SquareLockup } from '@/components/music/Lockups';
import { useLibrary, useSignedIn } from '@/data/music/queries';
import { useSpotifySignedIn } from '@/extension/useSpotifyAuth';
import { useLocalMusic } from '@/state/localMusic';
import { useDownloads } from '@/playback/downloadedStore';
import { syncDownloadsWithDisk } from '@/playback/download';
import { playList } from '@/components/music/play';

const links = [
  { title: 'Playlists', to: '/library/playlists', Icon: ListMusic },
  { title: 'Albums', to: '/library/albums', Icon: Album },
  { title: 'Artists', to: '/library/artists', Icon: Users },
  { title: 'Songs', to: '/library/songs', Icon: Music2 },
  { title: 'Recently Played', to: '/library/recent', Icon: Clock3 },
  { title: 'Made for You', to: '/library/made-for-you', Icon: Radio },
  { title: 'Downloads', to: '/downloads', Icon: Download },
  { title: 'Local Music', to: '/local-music', Icon: FolderOpen },
];

export default function LibraryHomePage() {
  const signedIn = useSignedIn();
  const spotify = useSpotifySignedIn();
  const playlists = useLibrary('playlists');
  const albums = useLibrary('albums');
  const entries = useLocalMusic((s) => s.entries);
  const load = useLocalMusic((s) => s.load);
  const downloads = useDownloads((s) => s.meta);
  useEffect(() => { void load().catch(() => {}); void syncDownloadsWithDisk().catch(() => {}); }, [load]);
  const p = playlists.data?.pages[0]?.data.grid ?? [];
  const a = albums.data?.pages[0]?.data.grid ?? [];
  const recent = Array.from({ length: Math.max(p.length, a.length) }, (_, i) => [p[i], a[i]])
    .flat().filter((item) => !!item).slice(0, 12);
  const deviceTracks = [...entries.map((entry) => entry.track), ...Object.values(downloads).map((entry) => entry.track)];
  const rows = spotify ? [...links, { title: 'Spotify Playlists', to: '/spotify', Icon: ListMusic }] : links;
  return <>
    <PageHeader title="Library" />
    <div className="mx-(--body-gutter) mt-5">
      <nav aria-label="Library sections" className="ciel-library-sections">
        {rows.map(({ title, to, Icon }) => <PrefetchLink key={to} to={to}
          className="ciel-library-row flex items-center gap-3 px-4 py-3.5 text-primary">
          <Icon size={23} className="text-secondary" />
          <span className="flex-1 type-body">{title}</span><ChevronRight size={17} className="text-secondary" />
        </PrefetchLink>)}
      </nav>
      {signedIn && recent.length > 0 && <section className="mt-8">
        <h2 className="mb-4 type-header-emphasized">Recently Added</h2>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {recent.map((item) => <li key={item.id}>{item.kind === 'artist' ? <CircleLockup item={item} /> : <SquareLockup item={item} />}</li>)}
        </ul>
      </section>}
      {deviceTracks.length > 0 && <section className="mt-8 pb-8">
        <h2 className="mb-4 type-header-emphasized">On Device</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {deviceTracks.slice(0, 12).map((track, index) => <li key={track.videoId}>
            <button className="w-full rounded-xl bg-quinary p-3 text-left" onClick={() => playList(deviceTracks, index, { source: { title: 'On Device', type: 'other' } })}>
              <span className="mb-2 grid aspect-square place-items-center rounded-lg bg-white/5"><Music2 size={28} /></span>
              <span className="block truncate">{track.title}</span>
              <span className="block truncate text-secondary">{track.artists.map((artist) => artist.name).join(', ')}</span>
            </button>
          </li>)}
        </ul>
      </section>}
      {!signedIn && <p className="mt-6 text-secondary">Sign in to see your online library. Downloads and local music are available here anytime.</p>}
    </div>
  </>;
}
