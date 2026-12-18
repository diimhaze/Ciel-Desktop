// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { isVisibleFocusable } from './focus';

it('excludes controls hidden by ancestors or CSS', () => {
  const parent = document.createElement('div');
  const button = document.createElement('button');
  parent.append(button);
  document.body.append(parent);
  try {
    expect(isVisibleFocusable(button)).toBe(true);
    parent.style.display = 'none';
    expect(isVisibleFocusable(button)).toBe(false);
    parent.style.display = '';
    parent.hidden = true;
    expect(isVisibleFocusable(button)).toBe(false);
    parent.hidden = false;
    button.disabled = true;
    expect(isVisibleFocusable(button)).toBe(false);
  } finally { parent.remove(); }
});
