// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { containTabFocus, isVisibleFocusable } from './focus';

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

it('wraps tab focus inside a modal surface', () => {
  const modal = document.createElement('div');
  modal.tabIndex = -1;
  const first = document.createElement('button');
  const last = document.createElement('button');
  const outside = document.createElement('button');
  modal.append(first, last);
  document.body.append(modal, outside);
  try {
    const tab = (shiftKey = false) => {
      const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, cancelable: true });
      containTabFocus(modal, event);
      return event.defaultPrevented;
    };
    outside.focus();
    expect(tab()).toBe(true);
    expect(document.activeElement).toBe(first);
    expect(tab(true)).toBe(true);
    expect(document.activeElement).toBe(last);
    expect(tab()).toBe(true);
    expect(document.activeElement).toBe(first);
  } finally { modal.remove(); outside.remove(); }
});
