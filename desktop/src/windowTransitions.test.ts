import { EventEmitter } from 'node:events';
import { expect, it } from 'vitest';
import { setWindowFullscreen } from './windowTransitions';

it('waits for the OS fullscreen transition', async () => {
  class Window extends EventEmitter {
    full = false;
    isFullScreen() { return this.full; }
    isDestroyed() { return false; }
    setFullScreen(_on: boolean) {}
  }
  const win = new Window();
  const result = setWindowFullscreen(win, true);
  let settled = false;
  void result.then(() => { settled = true; });
  await Promise.resolve();
  expect(settled).toBe(false);
  win.full = true;
  win.emit('enter-full-screen');
  expect(await result).toBe(true);
  expect(win.listenerCount('enter-full-screen')).toBe(0);
});
