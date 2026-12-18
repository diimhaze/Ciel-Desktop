import { useEffect, useRef } from 'react';
import { Navigate, useParams } from 'react-router';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';
import { CircleLockup, SquareLockup, VideoLockup } from '@/components/music/Lockups';
import { EmptyState, LoadError, LoadMoreError, NeedsExtension, stateStyles } from '@/components/music/States';
import { TrackList } from '@/components/music/TrackList';
import { isLibrarySection, LIBRARY_SECTIONS } from '@/data/music/library';
import { useLibrary, useSignedIn, useYouTubeReady } from '@/data/music/queries';
import { useYtAuth } from '@/extension/useYtAuth';
import { PlainSkeleton } from '@/skeletons/PageSkeletons';
import { seeAllGrid, seeAllTracks } from './pageStyles';

/** Asks for the next page when [target] scrolls into view. */
function useLoadMore(onVisible: (() => void) | null) {
  const target = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = target.current;
    if (!node || !onVisible) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onVisible(), {
      rootMargin: '600px 0px',
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [onVisible]);
  return target;
}

/** A library section (prompt §5.3): Recently Played, Artists, Albums, Songs, Made for You, All Playlists. */
export default function LibraryPage() {
  const section = useParams().section ?? '';
  const { missing } = useYouTubeReady();
  const auth = useYtAuth();
  const signedIn = useSignedIn();
  const library = useLibrary(isLibrarySection(section) ? section : 'playlists');
  const loadMore = useLoadMore(
    library.hasNextPage && !library.isFetchingNextPage && !library.isFetchNextPageError
      ? () => void library.fetchNextPage()
      : null,
  );

  if (!isLibrarySection(section)) return <Navigate to="/home" replace />;
  const title = LIBRARY_SECTIONS[section].title;
  const content = () => {
    if (missing) return <NeedsExtension what="your library" />;
    if (auth.state === 'unavailable') {
      return (
        <div className={stateStyles.state}>
          <p className={stateStyles.title}>Update the Ciel extension</p>
          <p className={stateStyles.detail}>The extension needs account access to show your library.</p>
          <PrefetchLink to="/extension" className={stateStyles.button}>
            Extension settings
          </PrefetchLink>
        </div>
      );
    }
    if (auth.state === 'ready' && !signedIn) {
      return (
        <div className={stateStyles.state}>
          <p className={stateStyles.title}>Sign in to see your library</p>
          <p className={stateStyles.detail}>Ciel uses the YouTube Music account this browser is signed in to.</p>
          <a href="https://music.youtube.com/" target="_blank" rel="noopener noreferrer" className={stateStyles.button}>
            Open YouTube Music
          </a>
        </div>
      );
    }
    if (library.isError && !library.data) return <LoadError error={library.error} onRetry={() => void library.refetch()} />;
    if (!library.data) return <PlainSkeleton />;

    const grid = library.data.pages.flatMap((page) => page.data.grid);
    const tracks = library.data.pages.flatMap((page) => page.data.tracks);
    return (
      <>
        {!grid.length && !tracks.length && <EmptyState title="Nothing here yet" />}
        {grid.length > 0 && (
          <ul className={seeAllGrid} data-wide={grid.every((i) => i.wide) || undefined}>
            {grid.map((item, i) => (
              <li key={`${item.id}-${i}`}>
                {item.kind === 'artist' ? (
                  <CircleLockup item={item} />
                ) : item.wide ? (
                  <VideoLockup item={item} />
                ) : (
                  <SquareLockup item={item} />
                )}
              </li>
            ))}
          </ul>
        )}
        {tracks.length > 0 && (
          <div className={seeAllTracks}>
            <TrackList
              tracks={tracks}
              variant="playlist"
              source={{ title, type: 'library', id: section }}
              onNearEnd={
                library.hasNextPage && !library.isFetchingNextPage && !library.isFetchNextPageError
                  ? () => void library.fetchNextPage()
                  : undefined
              }
            />
          </div>
        )}
        {grid.length > 0 && <div ref={loadMore} aria-hidden="true" />}
        {library.isFetchNextPageError && <LoadMoreError onRetry={() => void library.fetchNextPage()} />}
      </>
    );
  };
  return (
    <>
      <PageHeader title={title} back fallback="/library" />
      {content()}
    </>
  );
}
