import { shelfCardSpacing, shelfSection } from '@/components/shelf';
import type { MusicItem, Shelf } from '@/data/music/types';
import { CircleLockup, SquareLockup, VideoLockup } from './Lockups';
import { ShelfArrows, ShelfTitle, ShelfView, useShelfScroll } from './ShelfView';
import { carouselTarget, focusCarouselCard } from './carouselNavigation';

function ReleaseCard({ item }: { item: MusicItem }) {
  if (item.kind === 'artist') return <CircleLockup item={item} />;
  if (item.wide) return <VideoLockup item={item} />;
  return <SquareLockup item={item} />;
}

function ReleaseHeroes({ items, title }: { items: MusicItem[]; title: string }) {
  const { ref, edges, onScroll, page, dragProps } = useShelfScroll<HTMLUListElement>();
  return (
    <section className={shelfSection} aria-label={title} aria-roledescription="carousel">
      <ShelfTitle title={title} />
      <div className="group/shelf relative mb-2">
      <ul ref={ref} {...dragProps} onScroll={onScroll} aria-label={title}
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          const card = (event.target as HTMLElement).closest('li');
          if (!card || card.parentElement !== event.currentTarget) return;
          const index = Array.from(event.currentTarget.children).indexOf(card);
          const target = carouselTarget(event.key, index, items.length);
          if (target === null) return;
          event.preventDefault();
          event.stopPropagation();
          const step = target < index || event.key === 'End' ? -1 : 1;
          for (let next = target; next >= 0 && next < items.length; next += step) {
            if (focusCarouselCard(event.currentTarget, next)) break;
          }
        }}
        className={`-my-[15px] flex snap-x snap-mandatory overflow-x-auto px-(--body-gutter) py-[15px] scroll-px-(--body-gutter) [scrollbar-width:none] ${shelfCardSpacing}`}>
        {items.map((item, index) => (
          <li key={`${item.id}-${index}`} className="w-[min(65%,220px)] flex-none snap-start">
            <ReleaseCard item={item} />
          </li>
        ))}
      </ul>
      <ShelfArrows edges={edges} page={page} />
      </div>
    </section>
  );
}

/** Ciel places six editorial cards first, followed by the remaining release shelves. */
export function ExploreReleases({ shelves }: { shelves: Shelf[] }) {
  const shown = shelves.filter((shelf) => shelf.items.length);
  const first = shown[0];
  if (!first) return null;
  return (
    <>
      <ReleaseHeroes title={first.title || 'New releases'} items={first.items.slice(0, 6)} />
      {first.items.length > 6 && <ShelfView shelf={{ ...first, items: first.items.slice(6) }} />}
      {shown.slice(1).map((shelf, index) => <ShelfView key={`${shelf.title}-${index}`} shelf={shelf} />)}
    </>
  );
}
