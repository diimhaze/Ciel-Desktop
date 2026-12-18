import { PrefetchLink } from '@/components/PrefetchLink';
import { shelfCardSpacing } from '@/components/shelf';
import type { MusicItem, Shelf } from '@/data/music/types';
import { Artwork } from './Artwork';
import { hrefFor } from './links';
import { playTrack } from './play';
import { ShelfArrows, ShelfView, useShelfScroll } from './ShelfView';
import { editorialParts } from './exploreLayout';
import { carouselTarget, focusCarouselCard } from './carouselNavigation';

function ReleaseCard({ item }: { item: MusicItem }) {
  const { kind, artist } = editorialParts(item.subtitle);
  const contents = <>
    <span className="block truncate text-[11px] font-semibold tracking-[.06em] text-secondary uppercase">{kind}</span>
    <span className="block truncate text-[20px] leading-[25px] font-semibold text-primary">{item.title}</span>
    <span className="mb-2 block truncate text-[20px] leading-[25px] font-semibold text-secondary">{artist}</span>
    <Artwork src={item.thumbnail} displayWidth={360} aspect={1.5} radius="10px" eager />
  </>;
  const href = hrefFor(item);
  const className = 'block w-full min-w-0 text-left';
  return href ? <PrefetchLink to={href} className={className}>{contents}</PrefetchLink> : (
    <button type="button" className={className} disabled={item.kind !== 'song' && item.kind !== 'video'}
      onClick={() => playTrack(item)}>{contents}</button>
  );
}

function ReleaseHeroes({ items, title }: { items: MusicItem[]; title: string }) {
  const { ref, edges, onScroll, page, dragProps } = useShelfScroll<HTMLUListElement>();
  return (
    <section aria-label={title} aria-roledescription="carousel">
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
        className={`flex snap-x snap-mandatory overflow-x-auto px-(--body-gutter) scroll-px-(--body-gutter) [scrollbar-width:none] ${shelfCardSpacing}`}>
        {items.map((item, index) => (
          <li key={`${item.id}-${index}`} className="w-[min(88%,360px)] flex-none snap-start">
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
