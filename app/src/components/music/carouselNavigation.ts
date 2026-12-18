/** Keyboard navigation for a horizontally scrolling card collection. */
export function carouselTarget(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case 'ArrowRight': return Math.min(count - 1, index + 1);
    case 'ArrowLeft': return Math.max(0, index - 1);
    case 'Home': return 0;
    case 'End': return count - 1;
    default: return null;
  }
}

export function focusCarouselCard(list: HTMLUListElement, index: number): boolean {
  const card = list.children[index] as HTMLElement | undefined;
  const control = card?.querySelector<HTMLElement>('a, button:not(:disabled)');
  if (!card || !control) return false;
  control.focus({ preventScroll: true });
  const inset = Number.parseFloat(getComputedStyle(list).paddingInlineStart) || 0;
  const left = list.scrollLeft + card.getBoundingClientRect().left - list.getBoundingClientRect().left - inset;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  list.scrollTo({ left, behavior: reduced ? 'auto' : 'smooth' });
  return true;
}
