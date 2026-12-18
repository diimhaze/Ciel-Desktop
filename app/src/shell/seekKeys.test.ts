import { describe, expect, it } from 'vitest';
import { seekKeyTarget } from './seekKeys';

describe('seekKeyTarget', () => {
  it('seeks and clamps keyboard steps to the track', () => {
    expect(seekKeyTarget('ArrowRight', 8, 10)).toBe(10);
    expect(seekKeyTarget('ArrowLeft', 2, 10)).toBe(0);
    expect(seekKeyTarget('Home', 8, 10)).toBe(0);
    expect(seekKeyTarget('End', 8, 10)).toBe(10);
    expect(seekKeyTarget('Tab', 8, 10)).toBeNull();
    expect(seekKeyTarget('ArrowRight', 0, 0)).toBeNull();
  });
});
