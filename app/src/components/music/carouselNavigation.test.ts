import { describe, expect, it } from 'vitest';
import { carouselTarget } from './carouselNavigation';

describe('carousel keyboard navigation', () => {
  it('moves between cards and stops at the ends', () => {
    expect(carouselTarget('ArrowRight', 1, 4)).toBe(2);
    expect(carouselTarget('ArrowLeft', 0, 4)).toBe(0);
    expect(carouselTarget('ArrowRight', 3, 4)).toBe(3);
    expect(carouselTarget('Home', 2, 4)).toBe(0);
    expect(carouselTarget('End', 1, 4)).toBe(3);
    expect(carouselTarget('Enter', 1, 4)).toBeNull();
    expect(carouselTarget('ArrowRight', 0, 0)).toBeNull();
  });
});
