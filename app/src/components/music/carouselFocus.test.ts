// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { focusCarouselCard } from './carouselNavigation';

it('focuses an available card and respects reduced motion', () => {
  const list = document.createElement('ul');
  list.innerHTML = '<li><button disabled>Unavailable</button></li><li><a href="#release">Release</a></li>';
  document.body.append(list);
  const scroll = vi.fn();
  list.scrollTo = scroll;
  const media = vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
  try {
    expect(focusCarouselCard(list, 0)).toBe(false);
    expect(focusCarouselCard(list, 1)).toBe(true);
    expect(document.activeElement).toBe(list.querySelector('a'));
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'auto' }));
  } finally {
    media.mockRestore();
    list.remove();
  }
});
