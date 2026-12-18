// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ShelfArrows } from './ShelfView';

describe('ShelfArrows', () => {
  it('reveals enabled arrows on keyboard focus', () => {
    const html = renderToStaticMarkup(<ShelfArrows edges={{ start: false, end: false }} page={() => {}} />);
    expect(html.match(/focus-visible:opacity-100/g)).toHaveLength(2);
  });
});
