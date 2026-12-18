// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ShelfArrows, ShelfScroller } from './ShelfView';

describe('ShelfArrows', () => {
  it('reveals enabled arrows on keyboard focus', () => {
    const html = renderToStaticMarkup(<ShelfArrows edges={{ start: false, end: false }} page={() => {}} />);
    expect(html.match(/focus-visible:opacity-100/g)).toHaveLength(2);
  });
});

it('clears shelf drag styles when pointer capture is lost', () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    act(() => root.render(<ShelfScroller kind="tracks"><li>Song</li></ShelfScroller>));
    const list = host.querySelector('ul')!;
    list.setPointerCapture = vi.fn();
    const pointer = (type: string, x: number) => list.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, clientX: x,
    }));
    act(() => { pointer('pointerdown', 10); pointer('pointermove', 30); });
    expect(list.style.cursor).toBe('grabbing');
    act(() => { pointer('lostpointercapture', 30); });
    expect(list.style.cursor).toBe('');
    expect(list.style.userSelect).toBe('');
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
